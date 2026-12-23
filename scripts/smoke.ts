/** Orders a meal through a running server with the official MCP client. Usage: npx tsx scripts/smoke.ts [base url] */
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = process.argv[2] ?? "http://localhost:3000";

const response = await fetch(`${base}/api/eval/token`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
});
assert.equal(response.status, 200);
const { token } = (await response.json()) as { token: string };

const client = new Client({ name: "smoke", version: "1.0.0" });
await client.connect(
  new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }),
);

async function call(name: string, args: Record<string, unknown> = {}): Promise<any> {
  const started = performance.now();
  const result = await client.callTool({ name, arguments: args });
  console.log(`${name.padEnd(20)} ${result.isError ? "refused" : "ok"} ${Math.round(performance.now() - started)} ms`);
  return result.isError ? JSON.parse((result.content as { text: string }[])[0]!.text) : result.structuredContent;
}

const found = await call("search_restaurants", { max_price: 300, max_eta_minutes: 30, min_spice: 3 });
const dish = found.restaurants[0].matching_dishes[0];
await call("add_to_cart", { dish_id: dish.dish_id });
assert.equal((await call("place_order", { confirmation_id: "guess" })).error.code, "CONFIRMATION_INVALID");
const { confirmation_id } = await call("preview_order");
const placed = await call("place_order", { confirmation_id });
assert.equal(placed.status, "PLACED");
assert.equal((await call("track_order", { order_id: placed.order.order_id })).total, dish.price);
assert.equal((await call("cancel_order", { order_id: placed.order.order_id })).status, "CANCELLED");
await client.close();
console.log("Smoke test passed.");
