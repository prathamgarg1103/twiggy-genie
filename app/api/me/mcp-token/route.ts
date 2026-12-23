import { userRoute } from "@/src/http/api";
import { issueToken } from "@/src/services/users";

/** Lets a signed-in user connect Cursor, Claude or MCP Inspector. Shown once, stored only as a hash. */
export const POST = userRoute(async ({ db, user }) =>
  Response.json({ token: await issueToken(db, user.id, "mcp") }, { status: 201 }),
);
