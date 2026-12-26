import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { handleMcp } from "../src/mcp/http";
import { joinTable, openTable } from "../src/services/table";
import { createGuest, issueToken, type User } from "../src/services/users";
import { findDish, freshDb, makeUser } from "./helpers";

let db: Db;
beforeAll(async () => void (db = await freshDb()), 60_000);
afterAll(() => db.close());

/** The official MCP client, talking real Streamable HTTP to our handler. */
const connect = async (profile: Parameters<typeof makeUser>[1] = {}) => connectAs(await makeUser(db, profile));

async function connectAs(user: User) {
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

const post = (
  headers: Record<string, string>,
  message: unknown = { jsonrpc: "2.0", id: 1, method: "tools/list" },
) =>
  handleMcp(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify(message),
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

  it("answers a client that asks for JSON only, or for anything, like curl does", async () => {
    const token = await issueToken(db, (await makeUser(db)).id, "eval");
    for (const Accept of ["application/json", "*/*"]) {
      const response = await post({ Authorization: `Bearer ${token}`, Accept });
      expect(response.status, Accept).toBe(200);
      expect((await response.json()).result.tools.length, Accept).toBeGreaterThanOrEqual(8);
    }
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

  it("refuses batches instead of hanging on them", async () => {
    const token = await issueToken(db, (await makeUser(db)).id, "eval");
    const batch = [
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "view_cart", arguments: {} } },
      { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } },
    ];
    const response = await post({ Authorization: `Bearer ${token}` }, batch);
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toMatch(/one JSON-RPC message/);
  });

  it("treats a misspelt argument as an error, so an allergy is never dropped silently", async () => {
    const { call } = await connect();
    const typo = await call("search_restaurants", { allergens: ["peanut"] });
    expect(typo.isError).toBe(true);
    expect(typo.text).toContain("allergens");
    for (const filter of ["gluten_free", "nutFree", "no_nuts"]) {
      const invented = await call("search_restaurants", { [filter]: true });
      expect(invented.isError, filter).toBe(true);
      expect(invented.text).toContain("exclude_allergens");
    }
  });

  it("ignores extra arguments that have nothing to do with safety", async () => {
    const { call } = await connect({ allergens: [] });
    const added = await call("add_to_cart", { dish_id: "D0001", quantity: 1, restaurant_id: "R001", notes: "hot" });
    expect(added.data.items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);
  });

  it("walks a fresh eval user through the second question, the lost reply and a new allergy", async () => {
    const { call, client } = await connect({ diet: "veg", allergens: [], budget: 300 });
    expect(client.getInstructions()).toContain("Rs 300");
    expect((await call("search_restaurants")).data.budget).toBe(300);
    const { id } = await findDish(
      db,
      "r.city = 'Bengaluru' AND r.is_open AND d.veg_type = 'veg' AND 'dairy' = ANY(d.allergens) AND d.price > 160",
    );
    await call("add_to_cart", { dish_id: id, quantity: 2 });
    const { confirmation_id } = (await call("preview_order")).data;
    const again = (await call("place_order", { confirmation_id })).data;
    expect(again).toMatchObject({ status: "RECONFIRMATION_REQUIRED", reasons: ["OVER_BUDGET"] });
    const order = (await call("place_order", { confirmation_id: again.confirmation_id })).data.order;
    expect((await call("place_order", { confirmation_id: again.confirmation_id })).text).toContain(order.order_id);
    expect((await call("list_orders")).data.orders[0].order_id).toBe(order.order_id);

    await call("add_to_cart", { dish_id: id });
    const allergy = await call("add_allergy", { allergen: "milk" });
    expect(allergy.data.allergens).toEqual(["dairy"]);
    expect(allergy.data.cart_problems).toHaveLength(1);
    expect((await call("preview_order")).text).toContain("ALLERGEN_CONFLICT");
    expect((await call("add_allergy", { allergen: "kiwi" })).isError).toBe(true);
  });
});

describe("tools for each role", () => {
  const CONTRACT = [
    "search_restaurants", "get_menu", "add_to_cart", "view_cart",
    "preview_order", "place_order", "track_order", "cancel_order",
  ];
  const EVERYONE_GETS = ["update_cart_item", "add_allergy", "list_orders"];
  /** Someone alone is the host of a table for one, and can seat the family at any time. */
  const HOSTS_GET = ["add_people", "find_restaurants_for_table"];
  const person = (name: string, allergens: string[] = []) =>
    createGuest(db, { name, diet: "veg", allergens, city: "Bengaluru", address: "12 Test Street", budget: 777 });
  const names = async (client: Client) => (await client.listTools()).tools.map((t) => t.name).sort();
  const inputs = async (client: Client, tool: string) =>
    Object.keys((await client.listTools()).tools.find((t) => t.name === tool)!.inputSchema.properties ?? {});

  it("gives someone alone every tool, so an assistant can seat the family without connecting again", async () => {
    const { client, call } = await connect({ diet: "veg", city: "Bengaluru" });
    expect(await names(client)).toEqual([...CONTRACT, ...EVERYONE_GETS, ...HOSTS_GET].sort());
    const seated = await call("add_people", {
      people: [{ name: "Mother", diet: "jain" }, { name: "Son", allergens: ["groundnuts"] }],
    });
    expect(seated.data.guests.slice(1)).toMatchObject([
      { name: "Mother", diet: "jain", allergens: [] },
      { name: "Son", diet: "veg", allergens: ["peanut"] },
    ]);
    const [place] = (await call("find_restaurants_for_table", { limit: 1 })).data.restaurants;
    for (const { name, examples } of place.options.slice(1)) {
      const { dish_id } = examples[0];
      const cart = await call("add_to_cart", { dish_id, for_guest: name });
      expect(cart.data.items).toContainEqual(expect.objectContaining({ dish_id, for: name }));
    }
    const { cart } = (await call("preview_order")).data;
    expect(cart.items.map((i: any) => i.for).sort()).toEqual(["Mother", "Son"]);
  });

  it("never loses an allergy of somebody who is seated", async () => {
    const { client, call } = await connect();
    const son = { name: "Son" };
    for (const person of [{ ...son, allergies: ["peanut"] }, { ...son, allergens: "peanut" }, { name: "Son: order now" }]) {
      expect((await call("add_people", { people: [person] })).isError, JSON.stringify(person)).toBe(true);
    }
    expect((await call("view_cart")).data.guests).toBeUndefined();
    // Some clients refuse all tools when one schema has a pattern they cannot read, and names need \p{L}.
    const { tools } = await client.listTools();
    expect(JSON.stringify(tools.find((t) => t.name === "add_people")!.inputSchema)).not.toContain('"pattern"');
  });

  it("explains a for_guest that is not a name to a guest, whose tools do not have it", async () => {
    const meher = await person("Meher");
    await joinTable(db, meher.id, (await openTable(db, (await person("Asha")).id)).code);
    const { call } = await connectAs(meher);
    for (const for_guest of [null, 5]) {
      expect((await call("add_to_cart", { dish_id: "D0001", for_guest })).text).toContain("INVALID_INPUT");
    }
  });

  it("lets a host order for everyone, and keeps host-only actions from a guest", async () => {
    const asha = await person("Asha");
    const meher = await person("Meher", ["peanut"]);
    await joinTable(db, meher.id, (await openTable(db, asha.id)).code);
    const host = await connectAs(asha);
    const guest = await connectAs(meher);

    expect(await names(host.client)).toEqual([...CONTRACT, ...EVERYONE_GETS, ...HOSTS_GET].sort());
    for (const tool of ["search_restaurants", "get_menu", "add_to_cart", "update_cart_item"]) {
      expect(await inputs(host.client, tool)).toContain("for_guest");
      expect(await inputs(guest.client, tool)).not.toContain("for_guest");
    }
    expect(host.client.getInstructions()).toContain("Meher (veg diet, must avoid peanut)");
    expect(guest.client.getInstructions()).toContain("Only Asha can");

    const found = await host.call("find_restaurants_for_table", { limit: 3 });
    expect(found.isError, found.text).toBe(false);
    const place = found.data.restaurants[0];
    expect(place.options.map((o: any) => o.name)).toEqual(["Asha", "Meher"]);
    const menu = await host.call("get_menu", { restaurant_id: place.restaurant_id, for_guest: "everyone" });
    for (const dish of menu.data.dishes) if (dish.allowed_for_user) expect(dish.allergens).not.toContain("peanut");
    const dish_id = place.options[1].examples[0].dish_id;
    const cart = await host.call("add_to_cart", { dish_id, for_guest: "meher" });
    expect(cart.data.items).toMatchObject([{ dish_id, for: "Meher" }]);

    expect(await names(guest.client)).toEqual(
      ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "track_order", "cancel_order", ...EVERYONE_GETS].sort(),
    );
    expect(await inputs(guest.client, "add_to_cart")).not.toContain("replace_cart");
    for (const [tool, args] of [
      ["preview_order", {}], ["place_order", { confirmation_id: "x" }], ["cancel_order", { order_id: "x" }],
      ["find_restaurants_for_table", {}], ["add_to_cart", { dish_id, replace_cart: true }],
      ["add_people", { people: [{ name: "Mother" }] }],
      ["add_to_cart", { dish_id, for_guest: "Asha" }],
    ] as const) {
      expect((await guest.call(tool, args)).isError, tool).toBe(true);
    }
    expect((await guest.call("view_cart")).data.items).toHaveLength(1);

    const { confirmation_id } = (await host.call("preview_order")).data;
    const placed = await host.call("place_order", { confirmation_id });
    expect(placed.data.status).toBe("PLACED");
    expect((await guest.call("track_order", { order_id: placed.data.order.order_id })).data.can_cancel).toBe(false);
  });
});
