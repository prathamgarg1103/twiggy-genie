import { sessionRoute } from "@/src/http/api";
import { issueToken, revokeMcpTokens } from "@/src/services/users";

/** Lets a signed-in user connect Cursor, Claude or MCP Inspector. Shown once, stored only as a hash. */
export const POST = sessionRoute(async ({ db, user }) =>
  Response.json({ token: await issueToken(db, user.id, "mcp") }, { status: 201 }),
);

/** Disconnects all of them at once. */
export const DELETE = sessionRoute(async ({ db, user }) => {
  await revokeMcpTokens(db, user.id);
  return new Response(null, { status: 204 });
});
