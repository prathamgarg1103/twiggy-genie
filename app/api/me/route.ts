import { readBody, sessionRoute, userRoute } from "@/src/http/api";
import { profileBody } from "@/src/http/schemas";
import { updateProfile } from "@/src/services/users";

export const GET = userRoute(async ({ user }) => Response.json({ user }));

export const PUT = sessionRoute(async ({ request, db, user }) =>
  Response.json({ user: await updateProfile(db, user.id, await readBody(request, profileBody)) }),
);
