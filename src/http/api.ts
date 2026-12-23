import { z } from "zod";
import { getDb, type Db } from "../db/client";
import { AppError } from "../domain/errors";
import { userForToken, type User } from "../services/users";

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

export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    throw new AppError("INVALID_INPUT", "The request body must be valid JSON.");
  }
  return schema.parse(json);
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  if (error instanceof z.ZodError) {
    return Response.json({ error: { code: "INVALID_INPUT", message: z.prettifyError(error) } }, { status: 400 });
  }
  console.error(error);
  return Response.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, { status: 500 });
}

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
      const user = await userForToken(db, bearerToken(request) ?? sessionToken(request));
      return await handler({ request, db, user, params: await context.params });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
