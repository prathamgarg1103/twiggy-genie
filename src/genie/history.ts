import type { Db } from "../db/client";
import type { GenieMessage } from "./types";

/** How much of a conversation is kept, and how much of it the model reads. Two messages are one turn. */
const SAVED = 60;
const READ_BY_MODEL = 12;
const READ_IN_FULL = 4;

export async function loadMessages(db: Db, userId: string): Promise<GenieMessage[]> {
  const [chat] = await db.query<{ messages: GenieMessage[] }>(`SELECT messages FROM chats WHERE user_id = $1`, [userId]);
  return chat?.messages ?? [];
}

/**
 * Adds to the conversation. The row stays locked meanwhile, so two open windows cannot erase each other's messages.
 * A reply names its question: if New chat has erased the question meanwhile, the reply is not wanted any more.
 */
export async function addMessage(db: Db, userId: string, message: GenieMessage, questionId?: string): Promise<void> {
  await db.tx(async (tx) => {
    await tx.query(`INSERT INTO chats (user_id, messages) VALUES ($1, '[]') ON CONFLICT (user_id) DO NOTHING`, [userId]);
    await tx.query(`SELECT user_id FROM chats WHERE user_id = $1 FOR UPDATE`, [userId]);
    const saved = await loadMessages(tx, userId);
    if (questionId && !saved.some(({ id }) => id === questionId)) return;
    const messages = [...saved, message].slice(-SAVED);
    await tx.query(`UPDATE chats SET messages = $2, updated_at = now() WHERE user_id = $1`, [
      userId,
      JSON.stringify(messages),
    ]);
  });
}

export async function clearMessages(db: Db, userId: string): Promise<void> {
  await db.query(`DELETE FROM chats WHERE user_id = $1`, [userId]);
}

/**
 * What the model gets to read. The last two turns are complete, so "add the second one"
 * still finds the dish ids of the last search. Older turns keep only what was said.
 */
export function recentMessages(history: GenieMessage[]): GenieMessage[] {
  const recent = history.slice(-READ_BY_MODEL);
  const full = recent.length - READ_IN_FULL;
  return recent
    .map((message, i) => (i >= full ? message : { ...message, parts: message.parts.filter((p) => p.type === "text") }))
    .filter((message) => message.parts.length > 0);
}
