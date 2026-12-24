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

export async function saveMessages(db: Db, userId: string, messages: GenieMessage[]): Promise<void> {
  await db.query(
    `INSERT INTO chats (user_id, messages) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET messages = excluded.messages, updated_at = now()`,
    [userId, JSON.stringify(messages.slice(-SAVED))],
  );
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
