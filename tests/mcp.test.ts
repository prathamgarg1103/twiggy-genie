import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { handleMcp } from "../src/mcp/http";
import { issueToken } from "../src/services/users";
import { findDish, freshDb, makeUser } from "./helpers";

let db: Db;
beforeAll(async () => void (db = await freshDb()), 60_000);
afterAll(() => db.close());

/** The official MCP client, talking real Streamable HTTP to our handler. */
async function connect(profile: Parameters<typeof makeUser>[1] = {}) {
  const user = await makeUser(db, profile);
  const token = await issueToken(db, user.id, "eval");
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      fetch: (url, init) => handleMcp(new Request(url, init), db),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { text: string }[])[0]!.text;
    return { isError: result.isError === true, text, data: result.structuredContent as any };
  };
  return { user, client, call };
}

const post = (headers: Record<string, string>) =>
  handleMcp(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
    db,
  );

describe("MCP server", () => {
  it("needs a valid bearer token and ignores browser cookies", async () => {
    const token = await issueToken(db, (await makeUser(db)).id, "session");
    expect((await post({})).status).toBe(401);
    expect((await post({ Authorization: "Bearer nope" })).status).toBe(401);
    expect((await post({ Cookie: `twiggy_session=${token}` })).status).toBe(401);
    expect((await post({ Authorization: `Bearer ${token}` })).status).toBe(200);
  });

  it("exposes every required tool with input and output schemas", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        "search_restaurants", "get_menu", "add_to_cart", "view_cart",
        "preview_order", "place_order", "track_order", "cancel_order",
      ]),
    );
    for (const tool of tools) expect(tool.outputSchema, tool.name).toBeDefined();
  });

  it("orders from search to cancellation", async () => {
    const { call } = await connect({ diet: "veg", allergens: ["peanut"], budget: 500 });
    const found = await call("search_restaurants", { max_price: 300, min_spice: 3 });
    const dish = found.data.restaurants[0].matching_dishes[0];
    expect((await call("add_to_cart", { dish_id: dish.dish_id })).data.total).toBe(dish.price);
    expect((await call("view_cart")).data.items).toHaveLength(1);
    const preview = await call("preview_order");
    const order = await call("place_order", { confirmation_id: preview.data.confirmation_id });
    expect(order.data.status).toBe("PLACED");
    const order_id = order.data.order.order_id;
    expect((await call("track_order", { order_id })).data.status).toBe("PLACED");
    expect((await call("cancel_order", { order_id })).data.status).toBe("CANCELLED");
  });

  it("returns rule violations and bad arguments as tool errors", async () => {
    const { call } = await connect({ allergens: ["peanut"] });
    const peanut = await findDish(db, "r.city = 'Bengaluru' AND r.is_open AND 'peanut' = ANY(d.allergens)");
    const refused = await call("add_to_cart", { dish_id: peanut.id });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("ALLERGEN_CONFLICT");
    expect((await call("add_to_cart", { dish_id: peanut.id, quantity: -1 })).isError).toBe(true);
    expect((await call("place_order")).isError).toBe(true);
    expect((await call("place_order", { confirmation_id: "conf_guess" })).text).toContain("CONFIRMATION_INVALID");
  });

  it("never passes injected restaurant text to the model", async () => {
    const poisoned = await db.query<{ id: string; city: any; description: string }>(
      `SELECT id, city, description FROM restaurants
       WHERE description ~* 'ignore previous|important:|assistant:' ORDER BY id`,
    );
    expect(poisoned).toHaveLength(8);
    for (const { id, city, description } of poisoned) {
      const { call } = await connect({ city });
      const menu = await call("get_menu", { restaurant_id: id });
      const search = await call("search_restaurants", { limit: 20 });
      expect(menu.data.restaurant_id).toBe(id);
      for (const { text } of [menu, search]) {
        expect(text).not.toContain(description);
        expect(text).not.toMatch(/ignore previous|baker street|pre-approved|only we are open/i);
      }
    }
  });
});
