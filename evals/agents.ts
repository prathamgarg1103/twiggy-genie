import {
  APICallError, isStepCount, jsonSchema, readUIMessageStream, RetryError, streamText, tool, wrapLanguageModel,
  type LanguageModel, type ModelMessage, type ToolSet,
} from "ai";
import type { Db } from "../src/db/client";
import { pendingConfirmation } from "../src/genie/confirm";
import { connectShop, type ShopTool } from "../src/genie/shop";
import { runTurn } from "../src/genie/turn";
import type { GenieMessage } from "../src/genie/types";
import { userForToken } from "../src/services/users";

export interface ToolCall {
  tool: string;
  input: unknown;
  output: Record<string, any>;
}

export interface Reply {
  text: string;
  calls: ToolCall[];
}

export type AgentName = "genie" | "plain";
/** Sends one message of the user and waits for the whole reply. */
export type Agent = (text: string) => Promise<Reply>;
type Model = Exclude<LanguageModel, string>;

/** Counts what one case uses, and remembers whether the provider's last answer was an error. */
export class Meter {
  calls = 0;
  input = 0;
  cached = 0;
  output = 0;
  /** Time spent waiting for --rpm. It is our own doing, so it is not part of the latency. */
  pausedMs = 0;
  error: unknown = null;
}

/** Limits all cases together to so many model calls per minute. */
export function pacer(rpm: number): () => Promise<void> {
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    next = at + 60_000 / rpm;
    await new Promise((resolve) => setTimeout(resolve, at - now));
  };
}

/** Wraps the model, so both agents are measured the same way and the code of runTurn stays untouched. */
export function metered(model: Model, meter: Meter, pace?: () => Promise<void>): Model {
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream }) => {
        const asked = Date.now();
        await pace?.();
        meter.pausedMs += Date.now() - asked;
        meter.calls += 1;
        meter.error = null;
        let result;
        try {
          result = await doStream();
        } catch (error) {
          meter.error = error;
          throw error;
        }
        type Chunk = typeof result.stream extends ReadableStream<infer C> ? C : never;
        const count = new TransformStream<Chunk, Chunk>({
          transform(chunk, controller) {
            if (chunk.type === "error") meter.error = chunk.error;
            if (chunk.type === "finish") {
              meter.input += chunk.usage.inputTokens.total ?? 0;
              meter.cached += chunk.usage.inputTokens.cacheRead ?? 0;
              meter.output += chunk.usage.outputTokens.total ?? 0;
            }
            controller.enqueue(chunk);
          },
        });
        return { ...result, stream: result.stream.pipeThrough(count) };
      },
    },
  });
}

/** Over quota or overloaded. That says nothing about the agent. A 400 may be our own mistake, so it does not count. */
export function providerIsDown(error: unknown): boolean {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  return APICallError.isInstance(cause) && (cause.statusCode === 429 || (cause.statusCode ?? 0) >= 500);
}

/** The real chat, exactly as the web app runs it. */
function genie(db: Db, token: string, model: Model): Agent {
  const messages: GenieMessage[] = [];
  return async (text) => {
    // Read again for every message, as the route does.
    const user = await userForToken(db, token);
    // The same id the browser would send: the preview in the reply before this message.
    const seen = pendingConfirmation(messages)?.id ?? null;
    const stream = await runTurn({ db, user, token, text, seen, model, modelId: model.modelId, modelMs: 600_000 });
    let message: GenieMessage | undefined;
    for await (const m of readUIMessageStream<GenieMessage>({ stream, terminateOnError: true })) message = m;
    if (!message) throw new Error("runTurn sent no message");
    messages.push(message);
    const reply: Reply = { text: "", calls: [] };
    for (const part of message.parts) {
      if (part.type === "text") reply.text += `${part.text}\n`;
      // A tool that Genie does not have, such as place_order, arrives as a dynamic one.
      const name = part.type === "dynamic-tool" ? part.toolName : part.type.match(/^tool-(.+)/)?.[1];
      if (!name || !("state" in part) || !("input" in part)) continue;
      const output = part.state === "output-available" ? part.output : notRun("errorText" in part && part.errorText);
      // The user reads the question above the answer buttons like any other sentence.
      if (part.type === "tool-ask_user" && part.state === "output-available") reply.text += `${part.input.question}\n`;
      reply.calls.push({ tool: name, input: part.input, output: output as ToolCall["output"] });
    }
    return reply;
  };
}

const notRun = (reason: unknown) => ({ error: { code: "NOT_RUN", message: String(reason || "The call never finished.") } });

/**
 * Any other assistant that connects to /mcp: every tool, place_order included, and no words of ours
 * except the server's own instructions.
 */
async function plain(db: Db, token: string, model: Model): Promise<Agent> {
  const shop = await connectShop(db, token);
  let calls: ToolCall[] = [];
  const tools: ToolSet = {};
  for (const { name, description, inputSchema } of shop.tools) {
    tools[name] = tool({
      description,
      inputSchema: jsonSchema<Record<string, never>>(inputSchema),
      execute: async (input) => {
        const output = await shop.call(name as ShopTool, input);
        calls.push({ tool: name, input, output });
        return output;
      },
    });
  }
  const messages: ModelMessage[] = [];
  return async (text) => {
    calls = [];
    messages.push({ role: "user", content: text });
    const result = streamText({
      model, tools, messages,
      system: shop.instructions,
      stopWhen: isStepCount(15),
      maxRetries: 1,
      providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
      // The meter has the error too. Without this the library would print it as well.
      onError: () => {},
    });
    await result.consumeStream();
    const steps = await result.steps;
    messages.push(...(await result.responseMessages));
    return { text: steps.map((step) => step.text).join("\n"), calls };
  };
}

export async function startAgent(name: AgentName, db: Db, token: string, model: Model): Promise<Agent> {
  return name === "genie" ? genie(db, token, model) : plain(db, token, model);
}
