import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as postCart } from "../app/api/cart/route";
import { GET as getInvite, POST as postInvite } from "../app/api/invites/[code]/route";
import { GET as getEvents } from "../app/api/orders/[id]/events/route";
import { GET as getMenuRoute } from "../app/api/restaurants/[id]/menu/route";
import { GET as getTable } from "../app/api/table/route";
import type { Db } from "../src/db/client";
import { addToCart } from "../src/services/cart";
import { placeOrder, previewOrder } from "../src/services/orders";
import { joinAsGuest, openTable } from "../src/services/table";
import { createGuest, issueToken, type User } from "../src/services/users";
import { findDish, freshDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await freshDb();
  // The routes take their database from here.
  (globalThis as { twiggyDb?: Db }).twiggyDb = db;
}, 60_000);
afterAll(() => db.close());

const code = (expected: string) => expect.objectContaining({ code: expected });
const person = (name: string) =>
  createGuest(db, {
    name, diet: "nonveg", allergens: [], budget: null, city: "Bengaluru", address: `${name}'s home`,
  });

describe("the web routes", () => {
  const context = (invite: string) => ({ params: Promise.resolve({ code: invite }) });
  const join = (invite: string, body: object, cookie = "") =>
    postInvite(
      new Request(`http://localhost/api/invites/${invite}`, {
        method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body),
      }),
      context(invite),
    );
  const guest = { name: "Meher", diet: "veg", allergens: ["peanut"], budget: 300 };

  it("seats a new guest with a login cookie, and leaves nobody behind when it cannot", async () => {
    const { code: invite } = await openTable(db, (await person("Asha")).id);
    const shown = await getInvite(new Request("http://localhost"), context(invite));
    expect(await shown.json()).toEqual({ host: "Asha", city: "Bengaluru", restaurant: null, seats_taken: 1 });

    const joined = await join(invite, guest);
    expect(joined.status).toBe(201);
    const cookie = joined.headers.get("set-cookie")!.split(";")[0]!;
    const again = await getTable(new Request("http://localhost", { headers: { cookie } }), { params: Promise.resolve({}) });
    expect((await again.json()).seats).toMatchObject([{ name: "Asha" }, { name: "Meher", is_you: true }]);

    const count = async () => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM users`))[0]!.n;
    const before = await count();
    expect((await join(invite, guest)).status).toBe(409);
    await expect(joinAsGuest(db, "zzzzzz", { ...guest, diet: "veg" })).rejects.toEqual(code("NOT_FOUND"));
    expect((await join(invite, { name: "Kabir" })).status).toBe(400);
    expect(await count()).toBe(before);
    expect((await join(invite, {})).status).toBe(401);
    const kabir = await issueToken(db, (await person("Kabir")).id, "session");
    expect((await join(invite, {}, `twiggy_session=${kabir}`)).status).toBe(200);
  });

  it("treats a misspelt allergy filter as an error, like the MCP tools do", async () => {
    const headers = { authorization: `Bearer ${await issueToken(db, (await person("Asha")).id, "session")}` };
    const add = (body: object) =>
      postCart(new Request("http://localhost/api/cart", { method: "POST", headers, body: JSON.stringify(body) }), {
        params: Promise.resolve({}),
      });
    const paneer = await findDish(db, "r.city = 'Bengaluru' AND r.is_open AND 'dairy' = ANY(d.allergens)");
    expect((await add({ dish_id: paneer.id, exclude_allergen: ["dairy"] })).status).toBe(400);
    expect((await add({ dish_id: paneer.id, exclude_allergens: ["dairy"] })).status).toBe(422);
    expect((await add({ dish_id: paneer.id, restaurant_id: "R001" })).status).toBe(200);

    const menu = async (query: string) =>
      getMenuRoute(new Request(`http://localhost/api/restaurants/x/menu${query}`, { headers }), {
        params: Promise.resolve({ id: paneer.restaurant_id }),
      });
    const { dishes } = await (await menu("?exclude_allergens=dairy,soy")).json();
    expect(dishes.find((d: { dish_id: string }) => d.dish_id === paneer.id).allowed_for_user).toBe(false);
    expect((await menu("?exclude_allergen=dairy")).status).toBe(400);
  });

  it("streams every status until the order is delivered, and hides other people's orders", async () => {
    const before = process.env.SIMULATION_SPEED;
    process.env.SIMULATION_SPEED = "6000"; // 100 simulated minutes per second
    try {
      const asha = await person("Asha");
      const dish = await findDish(db, "r.city = 'Bengaluru' AND r.is_open");
      await addToCart(db, asha.id, { dish_id: dish.id, quantity: 1 });
      const placed = await placeOrder(db, asha.id, (await previewOrder(db, asha.id)).confirmation_id);
      if (placed.status !== "PLACED") throw new Error("expected an order");
      const watch = async (user: User) =>
        getEvents(
          new Request("http://localhost", { headers: { authorization: `Bearer ${await issueToken(db, user.id, "session")}` } }),
          { params: Promise.resolve({ id: placed.order.order_id }) },
        );
      expect((await watch(await person("Kabir"))).status).toBe(404);
      const response = await watch(asha);
      expect(response.headers.get("content-type")).toBe("text/event-stream");
      const statuses = (await response.text()).trim().split("\n\n").map((e) => JSON.parse(e.replace(/^data: /, "")).status);
      expect(statuses.at(-1)).toBe("DELIVERED");
      expect(new Set(statuses).size).toBe(statuses.length);
    } finally {
      if (before === undefined) delete process.env.SIMULATION_SPEED;
      else process.env.SIMULATION_SPEED = before;
    }
  });
});
