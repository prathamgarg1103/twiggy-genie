import { publicRoute, sessionCookie, sessionToken } from "@/src/http/api";
import { revokeToken } from "@/src/services/users";

export const POST = publicRoute(async ({ request, db }) => {
  const token = sessionToken(request);
  if (token) await revokeToken(db, token);
  return new Response(null, { status: 204, headers: { "Set-Cookie": sessionCookie("", 0) } });
});
