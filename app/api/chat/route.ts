import { createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import { clearMessages, loadMessages } from "@/src/genie/history";
import { genieModel } from "@/src/genie/model";
import { runTurn } from "@/src/genie/turn";
import { bearerToken, readBody, sessionToken, userRoute } from "@/src/http/api";

/** Seconds. A turn can take ten model calls. */
export const maxDuration = 60;

/**
 * Only the new text, and which preview is on the screen. The history comes from the database, so nobody
 * can forge a tool result or a preview.
 */
const chatBody = z.object({ text: z.string().trim().min(1).max(500, "Keep it under 500 characters."), seen: z.string().nullable().default(null) });

export const GET = userRoute(async ({ db, user }) => Response.json({ messages: await loadMessages(db, user.id) }));

export const POST = userRoute(async ({ request, db, user }) => {
  const { text, seen } = await readBody(request, chatBody);
  // userRoute has already accepted this token.
  const token = (bearerToken(request) ?? sessionToken(request))!;
  const stream = await runTurn({ db, user, token, text, seen, ...genieModel() });
  return createUIMessageStreamResponse({ stream });
});

export const DELETE = userRoute(async ({ db, user }) => {
  await clearMessages(db, user.id);
  return new Response(null, { status: 204 });
});
