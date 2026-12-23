import { publicRoute, readBody, sessionCookie } from "@/src/http/api";
import { loginBody } from "@/src/http/schemas";
import { issueToken, logIn } from "@/src/services/users";

export const POST = publicRoute(async ({ request, db }) => {
  const { email, password } = await readBody(request, loginBody);
  const user = await logIn(db, email, password);
  const token = await issueToken(db, user.id, "session");
  return Response.json({ user }, { headers: { "Set-Cookie": sessionCookie(token, 30 * 86_400) } });
});
