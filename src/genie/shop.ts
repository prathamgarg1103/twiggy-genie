import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { Db } from "../db/client";
import { handleMcp } from "../mcp/http";
import type { GenieTools, Refusal } from "./types";

export type ShopTool = Exclude<keyof GenieTools, "ask_user">;

export interface Shop {
  /** What the server offers this user. A guest at a shared table gets fewer tools than its host. */
  tools: Tool[];
  instructions: string;
  has(name: ShopTool): boolean;
  call<N extends ShopTool>(name: N, input: GenieTools[N]["input"]): Promise<GenieTools[N]["output"]>;
}

/**
 * Genie's only way to touch the shop: the official MCP client, talking to our own MCP server
 * with the user's own token. Requests go straight to the handler instead of over the network,
 * but the login, checks and limits are the same as for any other MCP client.
 */
export async function connectShop(db: Db, token: string): Promise<Shop> {
  const client = new Client({ name: "twiggy-genie", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      fetch: (url, init) => handleMcp(new Request(url, init), db),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const { tools } = await client.listTools();
  return {
    tools,
    instructions: client.getInstructions() ?? "",
    has: (name) => tools.some((tool) => tool.name === name),
    call: async (name, input) => {
      const result = (await client.callTool({ name, arguments: input })) as CallToolResult;
      return (result.isError ? refusal(result) : result.structuredContent) as GenieTools[typeof name]["output"];
    },
  };
}

/** Our own refusals are JSON. The MCP library answers in plain text when a tool's input is malformed. */
function refusal(result: CallToolResult): Refusal {
  const text = result.content.map((part) => (part.type === "text" ? part.text : "")).join("");
  return text.startsWith("{") ? JSON.parse(text) : { error: { code: "INVALID_INPUT", message: text } };
}
