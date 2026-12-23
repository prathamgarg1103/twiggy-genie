import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Db } from "../db/client";
import { bearerToken, errorResponse } from "../http/api";
import { userForToken } from "../services/users";
import { createMcpServer } from "./server";

/**
 * Streamable HTTP without sessions: every request carries its own token and gets
 * its own server, so any serverless instance can answer it. Bearer only: accepting
 * the browser cookie here would let other websites call tools as the user.
 */
export async function handleMcp(request: Request, db: Db): Promise<Response> {
  try {
    const user = await userForToken(db, bearerToken(request));
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await createMcpServer(db, user).connect(transport);
    return await transport.handleRequest(request);
  } catch (error) {
    const response = errorResponse(error);
    if (response.status === 401) response.headers.set("WWW-Authenticate", "Bearer");
    return response;
  }
}
