import { waitUntil } from "@vercel/functions";
import {
  consumeStream, convertToModelMessages, createUIMessageStream, generateId, hasToolCall, isStepCount, jsonSchema,
  streamText, tool, toUIMessageStream,
  type InferUIMessageChunk, type LanguageModel, type ToolSet, type UIMessageStreamWriter,
} from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import type { CartView, PlaceResult } from "../mcp/schemas";
import type { User } from "../services/users";
import { isYes, pendingConfirmation, PREVIEW_REQUEST } from "./confirm";
import { loadMessages, recentMessages, saveMessages } from "./history";
import { requireKey } from "./model";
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
  model: LanguageModel;
  /** Recorded in the stats, e.g. "gemini-helium". */
  modelId: string;
}

type Writer = UIMessageStreamWriter<GenieMessage>;

const MAX_STEPS = 10;
const MODEL_DOWN =
  "I cannot think right now: the AI model behind me is over its limit or not answering. Your cart is safe, and it can still be ordered from the bill.";

/** Refusals of a yes that a fresh preview puts right. */
const STALE: Record<string, string> = {
  CART_CHANGED: "The order changed after you saw it, so nothing was ordered. Here it is as it stands now.",
  CONFIRMATION_EXPIRED: "That was more than 10 minutes ago, so nothing was ordered. Here is the order again.",
  CONFIRMATION_INVALID: "That preview is no longer valid, so nothing was ordered. Here is the order again.",
};

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

/** Runs one turn of the conversation and saves it. The stream is what the browser receives. */
export async function runTurn(input: TurnInput): Promise<ReadableStream<InferUIMessageChunk<GenieMessage>>> {
  const { db, user, token, text, model } = input;
  const started = Date.now();
  const stats: TurnStats = { model: null, ms: 0, model_calls: 0, input_tokens: 0, output_tokens: 0 };
  const history = await loadMessages(db, user.id);
  const messages: GenieMessage[] = [...history, { id: generateId(), role: "user", parts: [{ type: "text", text }] }];
  const shop = await connectShop(db, token);

  // Who answers is decided here, in code. Only the last case involves a model.
  const pending = pendingConfirmation(history);
  let answer: (writer: Writer) => Promise<void>;
  if (pending && isYes(text) && shop.has("place_order")) {
    answer = (writer) => placeOrder(writer, shop, pending.id, user.table_id !== null);
  } else if (text === PREVIEW_REQUEST && shop.has("preview_order")) {
    answer = (writer) => showPreview(writer, shop);
  } else {
    requireKey(model);
    const cart = await shop.call("view_cart", {});
    if (isRefusal(cart)) throw new Error(`view_cart failed: ${cart.error.message}`);
    answer = (writer) => askModel(writer, shop, input, messages, cart, stats);
  }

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
    onEnd: ({ messages: all }) => saveMessages(db, user.id, all),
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

async function showPreview(writer: Writer, shop: Shop): Promise<void> {
  const preview = await callTool(writer, shop, "preview_order", {});
  if (isRefusal(preview)) return say(writer, preview.error.message);
  say(writer, `That comes to ${rupees(preview.cart.total)}. Shall I place the order?`);
}

async function placeOrder(writer: Writer, shop: Shop, confirmation_id: string, atTable: boolean): Promise<void> {
  const result = await callTool(writer, shop, "place_order", { confirmation_id });
  if (isRefusal(result)) {
    const { code, message } = result.error;
    const stale = STALE[code];
    // Two quick taps on the button: the first one ordered.
    say(writer, code === "CONFIRMATION_USED" ? "That order is already placed. It was not ordered twice." : (stale ?? message));
    if (stale) await showPreview(writer, shop);
  } else if (result.status === "PLACED") {
    const { restaurant, eta_minutes } = result.order;
    say(writer, `Your order is placed. ${restaurant.name} should reach you in about ${eta_minutes} minutes.`);
  } else {
    say(writer, `${whyAskAgain(result, atTable)} Nothing is ordered yet. Do you still want it?`);
  }
}

type AskAgain = Extract<PlaceResult, { status: "RECONFIRMATION_REQUIRED" }>;

function whyAskAgain({ reasons, total, budget }: AskAgain, atTable: boolean): string {
  const why = [];
  if (reasons.includes("ABOVE_2000")) why.push(`The total is ${rupees(total)}, which is above ₹2,000.`);
  if (reasons.includes("OVER_BUDGET")) {
    // The result does not say whose share it is, and another person's budget is private.
    why.push(
      atTable
        ? "Someone's share is above their own budget."
        : `Your usual budget is ${rupees(budget!)}, and this is ${rupees(total)}.`,
    );
  }
  return why.join(" ");
}

async function askModel(
  writer: Writer, shop: Shop, { user, model, modelId }: TurnInput, messages: GenieMessage[], cart: CartView,
  stats: TurnStats,
): Promise<void> {
  /** The cart after a change that no preview has shown yet. */
  let unseen: CartView | null = null;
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
          if (name === "preview_order") unseen = null;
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
      user, cart, canAsk, instructions: shop.instructions, canPreview: shop.has("preview_order"),
    }),
    messages: await convertToModelMessages(recentMessages(messages), { tools, ignoreIncompleteToolCalls: true }),
    tools,
    stopWhen: [isStepCount(MAX_STEPS), hasToolCall("ask_user")],
    maxRetries: 1,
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
    // A model failure becomes a sentence below, so the reply stays readable and is saved.
    if (chunk.type === "error") failed = true;
    else writer.write(chunk);
  }
  if (openText) writer.write({ type: "text-end", id: openText });

  if (asked) return;
  const changed = unseen as CartView | null;
  const previewNext = changed !== null && changed.items.length > 0 && shop.has("preview_order");
  if (failed) {
    say(writer, MODEL_DOWN);
  } else if (last.finishReason === "tool-calls") {
    say(writer, `I could not finish that. ${await cartLine(shop)}`);
  } else if (last.text.trim() === "" && !previewNext) {
    say(writer, changed ? await cartLine(shop) : `I could not finish that. ${await cartLine(shop)}`);
  }
  if (previewNext) await showPreview(writer, shop);
}

async function cartLine(shop: Shop): Promise<string> {
  const cart = await shop.call("view_cart", {});
  if (isRefusal(cart)) return cart.error.message;
  if (cart.items.length === 0) return "The cart is empty.";
  const dishes = cart.items.map((item) => `${item.quantity} × ${item.name}`).join(", ");
  return `The cart has ${dishes}, ${rupees(cart.total)} in all.`;
}
