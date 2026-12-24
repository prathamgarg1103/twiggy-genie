import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { Db } from "../db/client";
import { bearerToken, errorResponse, readBody } from "../http/api";
import { party } from "../services/table";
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
    const message = await readBody(request, z.unknown());
    // MCP dropped batches in 2025. One request with 100 calls in it would also crowd out other users.
    if (Array.isArray(message)) {
      const error = { code: -32600, message: "Send one JSON-RPC message per request. MCP has no batching." };
      return Response.json({ jsonrpc: "2.0", id: null, error }, { status: 400 });
    }
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await createMcpServer(db, user, await party(db, user)).connect(transport);
    return await transport.handleRequest(request, { parsedBody: message });
  } catch (error) {
    const response = errorResponse(error);
    if (response.status === 401) response.headers.set("WWW-Authenticate", "Bearer");
    return response;
  }
}
