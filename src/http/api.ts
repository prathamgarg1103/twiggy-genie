import { z } from "zod";
import { getDb, type Db } from "../db/client";
import { AppError, toAppError } from "../domain/errors";
import { issueToken, requireSession, userForToken, type User } from "../services/users";

export const SESSION_COOKIE = "twiggy_session";

export function bearerToken(request: Request): string | null {
  return request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
}

export function sessionToken(request: Request): string | null {
  const cookies = request.headers.get("cookie")?.split(/;\s*/) ?? [];
  return cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1) ?? null;
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

const SESSION_SECONDS = 30 * 86_400;

/** Signs the user in: the login goes into a cookie that scripts on the page cannot read. */
export async function startSession(db: Db, user: User, status = 200): Promise<Response> {
  const token = await issueToken(db, user.id, "session");
  return Response.json({ user }, { status, headers: { "Set-Cookie": sessionCookie(token, SESSION_SECONDS) } });
}

/**
 * A form on another website can post to us, but it cannot send this content type. Without
 * the check, such a form could sign a visitor in to an account that somebody else controls.
 */
export function requireJson(request: Request): void {
  const type = request.headers.get("content-type")?.split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") throw new AppError("INVALID_INPUT", "Send Content-Type: application/json.");
}

const MAX_BODY_BYTES = 16 * 1024;

/** Counts the bytes that really arrive, because Content-Length is only what the sender claims. */
async function readText(request: Request): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new AppError("INVALID_INPUT", "The request body is larger than 16 KB.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  const text = await readText(request);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError("INVALID_INPUT", "The request body must be valid JSON.");
  }
  return schema.parse(json);
}

export function errorResponse(error: unknown): Response {
  const known = toAppError(error);
  if (known) return Response.json({ error: { code: known.code, message: known.message } }, { status: known.status });
  if (error instanceof z.ZodError) {
    return Response.json({ error: { code: "INVALID_INPUT", message: z.prettifyError(error) } }, { status: 400 });
  }
  console.error(error);
  return Response.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, { status: 500 });
}

const anyToken = (request: Request) => bearerToken(request) ?? sessionToken(request);

type Context<P> = { params: Promise<P> };

/** A route anyone can call. */
export function publicRoute(handler: (input: { request: Request; db: Db }) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await handler({ request, db: getDb() });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** A route that needs a logged-in user, by bearer token or session cookie. */
export function userRoute<P = Record<string, never>>(
  handler: (input: { request: Request; db: Db; user: User; params: P }) => Promise<Response>,
) {
  return async (request: Request, context: Context<P>): Promise<Response> => {
    try {
      const db = getDb();
      const user = await userForToken(db, anyToken(request));
      return await handler({ request, db, user, params: await context.params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** A route for the signed-in person only, not for a token they gave to an agent. */
export function sessionRoute<P = Record<string, never>>(
  handler: (input: { request: Request; db: Db; user: User; params: P }) => Promise<Response>,
) {
  return userRoute<P>(async (input) => {
    await requireSession(input.db, anyToken(input.request));
    return handler(input);
  });
}
