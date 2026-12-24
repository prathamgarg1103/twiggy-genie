import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { AppError } from "../domain/errors";

const KEY = "GOOGLE_GENERATIVE_AI_API_KEY";

/** The provider reads its key from the environment when it is first called, not here. */
export function genieModel(): { model: LanguageModel; modelId: string } {
  const modelId = process.env.GENIE_MODEL || "gemini-helium";
  return { model: createGoogleGenerativeAI()(modelId), modelId };
}

/** Checked only when a turn needs the model, so a yes or a review still works without a key. */
export function requireKey(model: LanguageModel): void {
  const google = typeof model !== "string" && model.provider.startsWith("google");
  if (google && !process.env[KEY]) {
    throw new AppError("MODEL_UNAVAILABLE", `Genie has no AI model to think with. Set ${KEY} on the server.`);
  }
}
