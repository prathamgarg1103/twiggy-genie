import type { InferUIMessageChunk, LanguageModel } from "ai";
import type { Db } from "../db/client";
import type { User } from "../services/users";
import type { GenieMessage } from "./types";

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

/** Runs one turn of the conversation and saves it. The stream is what the browser receives. */
export async function runTurn(_input: TurnInput): Promise<ReadableStream<InferUIMessageChunk<GenieMessage>>> {
  throw new Error("runTurn is not built yet");
}
