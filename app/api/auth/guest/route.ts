import { publicRoute, readBody, requireJson, startSession } from "@/src/http/api";
import { guestBody } from "@/src/http/schemas";
import { createGuest } from "@/src/services/users";

/** Lets someone try the app without an email. The cookie is their only way back in. */
export const POST = publicRoute(async ({ request, db }) => {
  requireJson(request);
  const profile = await readBody(request, guestBody);
  const user = await createGuest(db, { ...profile, address: `Guest address, ${profile.city}` });
  return startSession(db, user, 201);
});
