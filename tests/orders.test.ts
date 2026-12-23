import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { addToCart, updateCartItem, viewCart } from "../src/services/cart";
import { cancelOrder, listOrders, placeOrder, previewOrder, trackOrder } from "../src/services/orders";
import { updateProfile, type User } from "../src/services/users";
import { findDish, freshDb, makeUser } from "./helpers";

let db: Db;
beforeAll(async () => void (db = await freshDb()), 60_000);
afterAll(() => db.close());

const add = (user: User, dish_id: string, quantity = 1, replace_cart = false) =>
  addToCart(db, user.id, { dish_id, quantity, replace_cart });
const code = (expected: string) => expect.objectContaining({ code: expected });

const OPEN_BLR = "r.city = 'Bengaluru' AND r.is_open";
const safeDish = (extra = "TRUE") => findDish(db, `${OPEN_BLR} AND ${extra}`);

async function placed(user: User) {
  await add(user, (await safeDish()).id);
  const { confirmation_id } = await previewOrder(db, user.id);
  const result = await placeOrder(db, user.id, confirmation_id);
  if (result.status !== "PLACED") throw new Error("expected the order to be placed");
  return { confirmation_id, order: result.order };
}

describe("cart guardrails", () => {
  it.each([
    ["an allergen", { allergens: ["peanut"] }, "'peanut' = ANY(d.allergens)", "ALLERGEN_CONFLICT"],
    ["untagged fish", { allergens: ["fish"] }, "d.name LIKE 'Fish Fry%'", "ALLERGEN_CONFLICT"],
    ["meat for a vegetarian", { diet: "veg" as const }, "d.veg_type = 'nonveg'", "DIET_CONFLICT"],
    ["egg for a vegetarian", { diet: "veg" as const }, "d.veg_type = 'egg'", "DIET_CONFLICT"],
    ["non-Jain food for a Jain", { diet: "jain" as const }, "d.veg_type = 'veg' AND NOT d.jain_friendly", "DIET_CONFLICT"],
    ["a closed restaurant", {}, "NOT r.is_open", "RESTAURANT_CLOSED"],
  ])("refuses %s", async (_label, profile, where, expected) => {
    const user = await makeUser(db, profile);
    await expect(add(user, (await findDish(db, where)).id)).rejects.toEqual(code(expected));
    expect((await viewCart(db, user)).items).toEqual([]);
  });
  it("keeps one restaurant per cart unless told to replace it", async () => {
    const user = await makeUser(db);
    const first = await safeDish();
    const second = await safeDish(`r.id <> '${first.restaurant_id}'`);
    await add(user, first.id);
    await expect(add(user, second.id)).rejects.toEqual(code("CART_RESTAURANT_CONFLICT"));
    expect((await add(user, second.id, 1, true)).items.map((i) => i.dish_id)).toEqual([second.id]);
  });
  it("a refused replacement leaves the old cart untouched", async () => {
    const user = await makeUser(db, { allergens: ["peanut"] });
    const safe = await safeDish("NOT 'peanut' = ANY(d.allergens)");
    await add(user, safe.id);
    const unsafe = await safeDish("'peanut' = ANY(d.allergens)");
    await expect(add(user, unsafe.id, 1, true)).rejects.toEqual(code("ALLERGEN_CONFLICT"));
    expect((await viewCart(db, user)).items.map((i) => i.dish_id)).toEqual([safe.id]);
  });
  it("adds, sets and removes quantities with correct totals", async () => {
    const user = await makeUser(db);
    const dish = await safeDish();
    await add(user, dish.id);
    expect((await add(user, dish.id, 2)).total).toBe(dish.price * 3);
    expect((await updateCartItem(db, user.id, { dish_id: dish.id, quantity: 2 })).total).toBe(dish.price * 2);
    expect((await updateCartItem(db, user.id, { dish_id: dish.id, quantity: 0 })).items).toEqual([]);
    await expect(updateCartItem(db, user.id, { dish_id: dish.id, quantity: 1 })).rejects.toEqual(code("NOT_FOUND"));
    await expect(previewOrder(db, user.id)).rejects.toEqual(code("CART_EMPTY"));
  });
  it("will not deliver from another city", async () => {
    const user = await makeUser(db, { city: "Delhi" });
    expect((await add(user, (await safeDish()).id)).problems).toHaveLength(1);
    await expect(previewOrder(db, user.id)).rejects.toEqual(code("OUT_OF_DELIVERY_AREA"));
  });
});

describe("confirmation", () => {
  it("places an order once, then empties the cart", async () => {
    const user = await makeUser(db);
    const { confirmation_id, order } = await placed(user);
    expect(order.status).toBe("PLACED");
    expect(order.items).toHaveLength(1);
    expect((await viewCart(db, user)).items).toEqual([]);
    await expect(placeOrder(db, user.id, confirmation_id)).rejects.toEqual(code("CONFIRMATION_USED"));
    expect(await listOrders(db, user.id)).toHaveLength(1);
  });
  it("places only one order when called twice at the same moment", async () => {
    const user = await makeUser(db);
    await add(user, (await safeDish()).id);
    const { confirmation_id } = await previewOrder(db, user.id);
    const results = await Promise.allSettled([1, 2, 3].map(() => placeOrder(db, user.id, confirmation_id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await listOrders(db, user.id)).toHaveLength(1);
  });
  it("rejects made-up, expired, superseded and other people's ids", async () => {
    const user = await makeUser(db);
    const thief = await makeUser(db);
    const dish = await safeDish();
    await add(user, dish.id);
    await add(thief, dish.id);
    await expect(placeOrder(db, user.id, "yes")).rejects.toEqual(code("CONFIRMATION_INVALID"));
    const old = await previewOrder(db, user.id);
    const current = await previewOrder(db, user.id);
    await expect(placeOrder(db, user.id, old.confirmation_id)).rejects.toEqual(code("CONFIRMATION_INVALID"));
    await expect(placeOrder(db, thief.id, current.confirmation_id)).rejects.toEqual(code("CONFIRMATION_INVALID"));
    await db.query(`UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1`, [current.confirmation_id]);
    await expect(placeOrder(db, user.id, current.confirmation_id)).rejects.toEqual(code("CONFIRMATION_EXPIRED"));
    expect(await listOrders(db, user.id)).toEqual([]);
  });
  it("rejects a confirmation once the cart, price or address changed", async () => {
    const dish = await safeDish();
    const changes: ((user: User) => Promise<unknown>)[] = [
      (user) => add(user, dish.id),
      (user) =>
        updateProfile(db, user.id, { name: "X", diet: "nonveg", allergens: [], city: "Bengaluru", address: "221B Baker Street", budget: null }),
      () => db.query(`UPDATE dishes SET price = price + 1 WHERE id = $1`, [dish.id]),
    ];
    for (const change of changes) {
      const user = await makeUser(db);
      await add(user, dish.id);
      const { confirmation_id } = await previewOrder(db, user.id);
      await change(user);
      await expect(placeOrder(db, user.id, confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
    }
    await db.query(`UPDATE dishes SET price = price - 1 WHERE id = $1`, [dish.id]);
  });
  it("re-checks safety when placing: new allergy, or restaurant closed since the preview", async () => {
    const dish = await safeDish("'gluten' = ANY(d.allergens)");
    const allergic = await makeUser(db);
    await add(allergic, dish.id);
    const first = await previewOrder(db, allergic.id);
    await db.query(`UPDATE users SET allergens = '{gluten}' WHERE id = $1`, [allergic.id]);
    await expect(placeOrder(db, allergic.id, first.confirmation_id)).rejects.toEqual(code("ALLERGEN_CONFLICT"));

    const late = await makeUser(db);
    await add(late, dish.id);
    const second = await previewOrder(db, late.id);
    await db.query(`UPDATE restaurants SET is_open = false WHERE id = $1`, [dish.restaurant_id]);
    await expect(placeOrder(db, late.id, second.confirmation_id)).rejects.toEqual(code("RESTAURANT_CLOSED"));
    await db.query(`UPDATE restaurants SET is_open = true WHERE id = $1`, [dish.restaurant_id]);
  });
  it.each([
    ["above Rs 2,000", null, 20, ["ABOVE_2000"]],
    ["over a small budget", 50, 1, ["OVER_BUDGET"]],
  ])("asks a second time %s", async (_label, budget, quantity, reasons) => {
    const user = await makeUser(db, { budget });
    await add(user, (await safeDish("d.price > 110")).id, quantity);
    const { confirmation_id } = await previewOrder(db, user.id);
    const first = await placeOrder(db, user.id, confirmation_id);
    if (first.status !== "RECONFIRMATION_REQUIRED") throw new Error("expected a second confirmation");
    expect(first.reasons).toEqual(reasons);
    expect(await listOrders(db, user.id)).toEqual([]);
    await expect(placeOrder(db, user.id, confirmation_id)).rejects.toEqual(code("CONFIRMATION_INVALID"));
    expect((await placeOrder(db, user.id, first.confirmation_id)).status).toBe("PLACED");
  });
});

describe("orders", () => {
  it("are private to their owner", async () => {
    const { order } = await placed(await makeUser(db));
    const other = await makeUser(db);
    await expect(trackOrder(db, other.id, order.order_id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(cancelOrder(db, other.id, order.order_id)).rejects.toEqual(code("NOT_FOUND"));
  });
  it("can be cancelled early but not after leaving the restaurant", async () => {
    const user = await makeUser(db);
    const { order } = await placed(user);
    const later = new Date(Date.now() + 24 * 3_600_000);
    expect((await trackOrder(db, user.id, order.order_id, later)).status).toBe("DELIVERED");
    await expect(cancelOrder(db, user.id, order.order_id, later)).rejects.toEqual(code("CANNOT_CANCEL"));
    expect((await cancelOrder(db, user.id, order.order_id)).status).toBe("CANCELLED");
    await expect(cancelOrder(db, user.id, order.order_id)).rejects.toEqual(code("CANNOT_CANCEL"));
  });
});
