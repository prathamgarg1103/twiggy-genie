import { isRefusal, type GenieMessage } from "./types";

/**
 * Placing an order takes two things, and code checks both of them:
 * a preview that is still waiting for an answer, and a message that says
 * yes and nothing else. The model is not involved, so no prompt, menu text
 * or guest name can talk it into ordering.
 */

/** What the "review" button sends. Code answers it with a preview, without asking the model. */
export const PREVIEW_REQUEST = "Show me the order before I confirm.";

/** Words that do not change what a yes means. */
const POLITE = new Set([
  "please", "pls", "plz", "thanks", "thank", "you", "bhai", "yaar", "genie", "now", "then", "🙏", "😊", "🙂",
]);

/** Longest first, so "confirm it" is read as one phrase and not as "confirm" plus a stray "it". */
const YES = [
  "yes", "yeah", "yep", "yup", "ok", "okay", "sure", "confirm", "confirmed", "confirm it", "proceed",
  "go ahead", "go for it", "do it", "place it", "place order", "place the order", "place my order", "order it",
  "haan", "haa", "han", "ji", "bilkul", "theek hai", "thik hai", "kar do", "kardo", "kar dijiye",
  "order kar do", "order kardo", "mangwa do", "mangwao", "laga do",
  "हाँ", "हां", "जी", "बिल्कुल", "ठीक है", "कर दो", "कर दीजिए", "ऑर्डर कर दो", "मंगवा दो",
  "👍", "👌", "✅",
].sort((a, b) => b.length - a.length);

/** Letters, emoji, a smile and signs that do not change a yes. Any other sign might: "？", "؟", "✗", ":(" or "/". */
const PLAIN = /^([\p{L}\p{M}\p{N}\p{Extended_Pictographic}\p{Emoji_Modifier}\s.,!…।'"’“”-]|:-?\))*$/u;

/**
 * True only if the whole message is made of yes phrases. "yes please, go ahead" is a yes.
 * "yes but make it two", "ok cancel it", "ok 👎" and "yes?" are not, so they go to the model instead.
 */
export function isYes(text: string): boolean {
  if (!PLAIN.test(text)) return false;
  const words = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+|\p{Extended_Pictographic}/gu) ?? [];
  let rest = words.filter((word) => !POLITE.has(word)).join(" ");
  if (rest === "") return false;
  while (rest !== "") {
    const phrase = YES.find((yes) => rest === yes || rest.startsWith(`${yes} `));
    if (!phrase) return false;
    rest = rest.slice(phrase.length + 1);
  }
  return true;
}

export interface PendingConfirmation {
  id: string;
  expires_at: string;
  total: number;
}

/**
 * The confirmation id a yes would agree to, or null if there is nothing to agree to.
 * It must come from Genie's latest reply, after its last change of the cart or the table. If that reply also
 * asked a question, a yes could be the answer to the question, so it does not count.
 */
export function pendingConfirmation(messages: GenieMessage[]): PendingConfirmation | null {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return null;
  let pending: PendingConfirmation | null = null;
  for (const part of last.parts) {
    // A refused change left the cart as it was, and a malformed question was never shown. Neither takes the preview back.
    if (!("output" in part) || isRefusal(part.output as object)) continue;
    if (part.type === "tool-ask_user") return null;
    if (part.type === "tool-add_to_cart" || part.type === "tool-update_cart_item") pending = null;
    if (part.type === "tool-add_people") pending = null;
    if (part.type === "tool-preview_order" && part.state === "output-available" && !isRefusal(part.output)) {
      const { confirmation_id, expires_at, cart } = part.output;
      pending = { id: confirmation_id, expires_at, total: cart.total };
    }
    if (part.type === "tool-place_order" && part.state === "output-available") {
      pending = null;
      if (!isRefusal(part.output) && part.output.status === "RECONFIRMATION_REQUIRED") {
        const { confirmation_id, expires_at, total } = part.output;
        pending = { id: confirmation_id, expires_at, total };
      }
    }
  }
  return pending;
}
