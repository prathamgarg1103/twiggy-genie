import { publicRoute, readBody, sessionCookie } from "@/src/http/api";
import { signupBody } from "@/src/http/schemas";
import { issueToken, signUp } from "@/src/services/users";

export const POST = publicRoute(async ({ request, db }) => {
  const { email, password, ...profile } = await readBody(request, signupBody);
  const user = await signUp(db, email, password, profile);
  const token = await issueToken(db, user.id, "session");
  return Response.json({ user }, { status: 201, headers: { "Set-Cookie": sessionCookie(token, 30 * 86_400) } });
});
