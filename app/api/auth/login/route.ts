import { publicRoute, readBody, requireJson, startSession } from "@/src/http/api";
import { loginBody } from "@/src/http/schemas";
import { logIn } from "@/src/services/users";

export const POST = publicRoute(async ({ request, db }) => {
  requireJson(request);
  const { email, password } = await readBody(request, loginBody);
  return startSession(db, await logIn(db, email, password));
});
