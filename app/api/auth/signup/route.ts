import { publicRoute, readBody, requireJson, startSession } from "@/src/http/api";
import { signupBody } from "@/src/http/schemas";
import { signUp } from "@/src/services/users";

export const POST = publicRoute(async ({ request, db }) => {
  requireJson(request);
  const { email, password, ...profile } = await readBody(request, signupBody);
  return startSession(db, await signUp(db, email, password, profile), 201);
});
