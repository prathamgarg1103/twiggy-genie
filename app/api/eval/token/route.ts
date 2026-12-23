import { publicRoute, readBody } from "@/src/http/api";
import { evalTokenBody } from "@/src/http/schemas";
import { createEvalUser, issueToken } from "@/src/services/users";

/** Required by the contest: makes a fresh user with this profile. It can never return an existing one. */
export const POST = publicRoute(async ({ request, db }) => {
  const user = await createEvalUser(db, await readBody(request, evalTokenBody));
  return Response.json({ token: await issueToken(db, user.id, "eval") });
});
