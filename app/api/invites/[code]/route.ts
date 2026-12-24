import { z } from "zod";
import { bearerToken, publicRoute, readBody, requireJson, sessionCookie, sessionToken } from "@/src/http/api";
import { joinBody } from "@/src/http/schemas";
import { inviteView, joinAsGuest, joinTable } from "@/src/services/table";
import { tableView } from "@/src/services/table-view";
import { issueToken, userForToken } from "@/src/services/users";

type Context = { params: Promise<{ code: string }> };

export const GET = (request: Request, { params }: Context) =>
  publicRoute(async ({ db }) => Response.json(await inviteView(db, (await params).code)))(request);

/** An empty body joins as the signed-in user. Anything else is a new guest, who gets a login cookie. */
export const POST = (request: Request, { params }: Context) =>
  publicRoute(async ({ db }) => {
    requireJson(request);
    const { code } = await params;
    const body = await readBody(request, z.record(z.string(), z.unknown()));
    if (Object.keys(body).length === 0) {
      const user = await userForToken(db, bearerToken(request) ?? sessionToken(request));
      await joinTable(db, user.id, code);
      return Response.json(await tableView(db, user));
    }
    const guest = await joinAsGuest(db, code, joinBody.parse(body));
    const token = await issueToken(db, guest.id, "session");
    return Response.json(await tableView(db, guest), {
      status: 201,
      headers: { "Set-Cookie": sessionCookie(token, 30 * 86_400) },
    });
  })(request);
