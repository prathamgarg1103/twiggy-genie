import { waitUntil } from "@vercel/functions";
import {
  consumeStream, convertToModelMessages, createUIMessageStream, generateId, isStepCount, jsonSchema,
  streamText, tool, toUIMessageStream,
  type InferUIMessageChunk, type LanguageModel, type ToolSet, type UIMessageStreamWriter,
} from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import type { CartView, OrderPreview, PlaceResult } from "../mcp/schemas";
import type { User } from "../services/users";
import { isYes, pendingConfirmation, PREVIEW_REQUEST } from "./confirm";
import { addMessage, loadMessages, recentMessages } from "./history";
import { requireKey } from "./model";
import { phrasesFor, type Phrases } from "./phrases";
import { systemPrompt } from "./prompt";
import { connectShop, type Shop, type ShopTool } from "./shop";
import { isRefusal, type GenieMessage, type GenieTools, type TurnStats } from "./types";

export interface TurnInput {
  db: Db;
  user: User;
  /** The user's own token. Genie can do nothing that this token does not allow. */
  token: string;
  /** What the user typed or said. */
  text: string;
  /** The confirmation id of the preview on the user's screen, or null. A yes can only mean that one. */
  seen: string | null;
  model: LanguageModel;
  /** Recorded in the stats, e.g. "gemini-helium". */
  modelId: string;
  /** How long the model may take in all. The evals allow more, because they pause between model calls. */
  modelMs?: number;
}

type Writer = UIMessageStreamWriter<GenieMessage>;

const MAX_STEPS = 10;
/**
 * All model calls of a turn together. The slowest turn of the evals took 28 seconds. The host stops the
 * function after 60, so this leaves 10 to say what happened, show the order and save the reply.
 */
const MODEL_MS = 50_000;

/** Refusals of a yes that a fresh preview puts right. */
const STALE = {
  CART_CHANGED: "changed",
  CONFIRMATION_EXPIRED: "expired",
  CONFIRMATION_INVALID: "invalid",
} as const;

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

/** Runs one turn of the conversation and saves it. The stream is what the browser receives. */
export async function runTurn(input: TurnInput): Promise<ReadableStream<InferUIMessageChunk<GenieMessage>>> {
  const { db, user, token, text, seen, model } = input;
  const started = Date.now();
  const stats: TurnStats = { model: null, ms: 0, model_calls: 0, input_tokens: 0, output_tokens: 0 };
  const history = await loadMessages(db, user.id);
  const question: GenieMessage = { id: generateId(), role: "user", parts: [{ type: "text", text }] };
  const messages = [...history, question];
  const shop = await connectShop(db, token);
  const phrases = phrasesFor(messages);

  // Who answers is decided here, in code. Only the last case involves a model.
  const pending = pendingConfirmation(history);
  let answer: (writer: Writer) => Promise<void>;
  const yes = pending !== null && isYes(text) && shop.has("place_order");
  if (yes && pending.id === seen) {
    answer = (writer) => placeOrder(writer, shop, phrases, pending.id);
  } else if (yes || (text === PREVIEW_REQUEST && shop.has("preview_order"))) {
    // A yes without the preview on the screen: the reply was made in another window, for example. So show it first.
    answer = (writer) => showPreview(writer, shop, phrases);
  } else {
    requireKey(model);
    const cart = await shop.call("view_cart", {});
    if (isRefusal(cart)) throw new Error(`view_cart failed: ${cart.error.message}`);
    answer = (writer) => askModel(writer, shop, phrases, input, messages, cart, stats);
  }

  // Saved before the answer exists, so a page that is reloaded meanwhile knows that one is coming.
  await addMessage(db, user.id, question);
  const stream = createUIMessageStream<GenieMessage>({
    originalMessages: messages,
    generateId,
    execute: async ({ writer }) => {
      writer.write({ type: "start" });
      await answer(writer);
      writer.write({ type: "finish", messageMetadata: { ...stats, ms: Date.now() - started } });
    },
    onError: (error) => {
      console.error(error);
      return "Something went wrong on our side. Check your cart before you try again.";
    },
    onEnd: ({ responseMessage }) => addMessage(db, user.id, responseMessage, question.id),
  });

  // Reading a second copy to the end finishes and saves the turn even if the browser goes away.
  // waitUntil tells Vercel not to freeze the function before that; elsewhere it does nothing.
  const [forBrowser, copy] = stream.tee();
  waitUntil(consumeStream({ stream: copy, onError: console.error }));
  return forBrowser;
}

/** Adds a sentence written by code to the reply. */
function say(writer: Writer, text: string): void {
  const id = generateId();
  writer.write({ type: "start-step" });
  writer.write({ type: "text-start", id });
  writer.write({ type: "text-delta", id, delta: text });
  writer.write({ type: "text-end", id });
  writer.write({ type: "finish-step" });
}

/** A tool call made by code. The browser sees it exactly like one made by the model. */
async function callTool<N extends "preview_order" | "place_order">(
  writer: Writer, shop: Shop, toolName: N, input: GenieTools[N]["input"],
) {
  const toolCallId = generateId();
  writer.write({ type: "start-step" });
  writer.write({ type: "tool-input-available", toolCallId, toolName, input });
  const output = await shop.call(toolName, input);
  writer.write({ type: "tool-output-available", toolCallId, output });
  writer.write({ type: "finish-step" });
  return output;
}

async function showPreview(writer: Writer, shop: Shop, phrases: Phrases): Promise<void> {
  const preview = await callTool(writer, shop, "preview_order", {});
  if (isRefusal(preview)) return say(writer, preview.error.message);
  say(writer, phrases.ask(rupees(preview.cart.total)));
}

async function placeOrder(writer: Writer, shop: Shop, phrases: Phrases, confirmation_id: string): Promise<void> {
  const result = await callTool(writer, shop, "place_order", { confirmation_id });
  if (isRefusal(result)) {
    const { code, message } = result.error;
    if (code in STALE) {
      const cart = await shop.call("view_cart", {});
      if (!isRefusal(cart) && cart.items.length === 0) return say(writer, phrases.nothingLeft);
      say(writer, phrases[STALE[code as keyof typeof STALE]]);
      await showPreview(writer, shop, phrases);
    } else {
      // Two quick taps on the button: the first one ordered.
      say(writer, code === "CONFIRMATION_USED" ? phrases.alreadyPlaced : message);
    }
  } else if (result.status === "PLACED") {
    const { restaurant, eta_minutes } = result.order;
    say(writer, phrases.placed(restaurant.name, eta_minutes!));
  } else {
    const cart = await shop.call("view_cart", {});
    const friendsPay = !isRefusal(cart) && (cart.guests ?? []).slice(1).some((guest) => guest.amount > 0);
    say(writer, `${whyAskAgain(result, phrases, friendsPay)} ${phrases.askAgain}`);
  }
}

type AskAgain = Extract<PlaceResult, { status: "RECONFIRMATION_REQUIRED" }>;

function whyAskAgain({ reasons, total, budget }: AskAgain, phrases: Phrases, friendsPay: boolean): string {
  const why = [];
  if (reasons.includes("ABOVE_2000")) why.push(phrases.above2000(rupees(total)));
  if (reasons.includes("OVER_BUDGET")) {
    // The result does not say whose share it is, and another person's budget is private.
    why.push(friendsPay ? phrases.shareOverBudget : phrases.overBudget(rupees(budget!), rupees(total)));
  }
  return why.join(" ");
}

async function askModel(
  writer: Writer, shop: Shop, phrases: Phrases, { user, model, modelId, modelMs = MODEL_MS }: TurnInput, messages: GenieMessage[],
  cart: CartView, stats: TurnStats,
): Promise<void> {
  /** The cart after a change that no preview has shown yet. */
  let unseen: CartView | null = null;
  /** The total of a preview the model made itself, as long as it is the latest word on the cart. */
  let previewed: number | null = null;
  let asked = false;

  const tools: ToolSet = {};
  for (const { name, description, inputSchema } of shop.tools) {
    // The model never learns that place_order exists. Only a plain yes, read by code, can order.
    if (name === "place_order") continue;
    tools[name] = tool({
      description,
      inputSchema: jsonSchema<Record<string, never>>(inputSchema),
      execute: async (args) => {
        const output = await shop.call(name as ShopTool, args);
        if (!isRefusal(output)) {
          if (name === "add_to_cart" || name === "update_cart_item") unseen = output as CartView;
          // A preview is for certain dishes and certain people. After a change of either, a yes to it orders nothing.
          if (name === "add_to_cart" || name === "update_cart_item" || name === "add_people") previewed = null;
          if (name === "preview_order") {
            unseen = null;
            previewed = (output as OrderPreview).cart.total;
          }
        }
        return output;
      },
    });
  }
  // One question at a time: if the last reply asked, this one has to act on the answer.
  const canAsk = !messages.at(-2)?.parts.some((part) => part.type === "tool-ask_user");
  if (canAsk) {
    tools.ask_user = tool({
      description: "Ask the user one question and end your turn. The options become buttons that send their text.",
      inputSchema: z.object({ question: z.string(), options: z.array(z.string()).min(2).max(4) }),
      execute: async () => {
        asked = true;
        return { waiting: true };
      },
    });
  }

  stats.model = modelId;
  let last = { text: "", finishReason: "" };
  const result = streamText({
    model,
    system: systemPrompt({
      user, cart, canAsk, language: phrases.toModel, instructions: shop.instructions, canPreview: shop.has("preview_order"),
    }),
    messages: await convertToModelMessages(recentMessages(messages), { tools, ignoreIncompleteToolCalls: true }),
    tools,
    // Not hasToolCall("ask_user"): a malformed question reaches nobody, so the model has to try again.
    stopWhen: [isStepCount(MAX_STEPS), () => asked],
    // After 2, 4 and 8 seconds. The free plan allows 15 calls a minute for all visitors together, so waiting often helps.
    maxRetries: 3,
    timeout: modelMs,
    providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
    prepareStep: () => {
      stats.model_calls += 1;
      return {};
    },
    onStepEnd: (step) => {
      last = step;
      stats.input_tokens += step.usage.inputTokens ?? 0;
      stats.output_tokens += step.usage.outputTokens ?? 0;
    },
    onError: ({ error }) => console.error("Genie's model failed:", error),
  });

  let failed = false;
  let openText: string | null = null;
  const chunks = toUIMessageStream<ToolSet, GenieMessage>({
    stream: result.stream, tools, sendStart: false, sendFinish: false, sendReasoning: false,
    onError: () => "That did not work.",
  });
  for await (const chunk of chunks) {
    if (chunk.type === "text-start") openText = chunk.id;
    if (chunk.type === "text-end") openText = null;
    // A model failure becomes a sentence below, so the reply stays readable and is saved. "abort" means the time was up.
    if (chunk.type === "error" || chunk.type === "abort") failed = true;
    else writer.write(chunk);
  }
  if (openText) writer.write({ type: "text-end", id: openText });

  if (asked) return;
  const changed = unseen as CartView | null;
  const total = previewed as number | null;
  const previewNext = changed !== null && changed.items.length > 0 && shop.has("preview_order");
  if (failed) {
    say(writer, phrases.modelDown);
  } else if (last.finishReason !== "stop") {
    // Out of steps, or Google cut the reply off, perhaps right after "I am adding it".
    say(writer, `${phrases.unfinished} ${await cartLine(shop, phrases)}`);
  } else if (last.text.trim() === "" && !previewNext && total === null) {
    say(writer, changed ? await cartLine(shop, phrases) : `${phrases.unfinished} ${await cartLine(shop, phrases)}`);
  }
  // Said by code, so this is always the last question of the reply, and a yes always answers it.
  if (previewNext) await showPreview(writer, shop, phrases);
  else if (total !== null) say(writer, phrases.ask(rupees(total)));
}

async function cartLine(shop: Shop, phrases: Phrases): Promise<string> {
  const cart = await shop.call("view_cart", {});
  if (isRefusal(cart)) return cart.error.message;
  if (cart.items.length === 0) return phrases.cartEmpty;
  const dishes = cart.items.map((item) => `${item.quantity} × ${item.name}`).join(", ");
  return phrases.cartHas(dishes, rupees(cart.total));
}
