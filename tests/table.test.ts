import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import type { Allergen, Diet } from "../src/domain/rules";
import { addAllergy, addToCart, updateCartItem, viewCart } from "../src/services/cart";
import { cancelOrder, listOrders, placeOrder, previewOrder, trackOrder } from "../src/services/orders";
import { addPeople, inviteView, joinTable, leaveTable, MAX_SEATS, openTable, removeGuest, sitsAt } from "../src/services/table";
import { tableView } from "../src/services/table-view";
import { createGuest, type User } from "../src/services/users";
import { findDish, freshDb } from "./helpers";

let db: Db;
beforeAll(async () => void (db = await freshDb()), 60_000);
afterAll(() => db.close());

const code = (expected: string) => expect.objectContaining({ code: expected });

interface Who { diet?: Diet; allergens?: Allergen[]; budget?: number | null; city?: "Bengaluru" | "Mumbai" }
const person = (name: string, who: Who = {}) =>
  createGuest(db, {
    name, diet: "nonveg", allergens: [], budget: null, city: "Bengaluru", address: `${name}'s home`, ...who,
  });

/** Asha hosts. Everyone else joins with the code. */
async function seat(host: Who, guests: Record<string, Who>) {
  const asha = await person("Asha", host);
  const { code: invite } = await openTable(db, asha.id);
  const others: User[] = [];
  for (const [name, who] of Object.entries(guests)) {
    const guest = await person(name, who);
    await joinTable(db, guest.id, invite);
    others.push(guest);
  }
  return { asha, invite, others };
}

const add = (user: User, dish_id: string, for_guest?: string, quantity = 1) =>
  addToCart(db, user.id, { dish_id, quantity, for_guest });

/** Dishes from one open Bengaluru restaurant that has everything these tests need. */
let nutty: { id: string; restaurant_id: string; price: number };
let plain: typeof nutty;
let second: typeof nutty;
beforeAll(async () => {
  const safe = "d.veg_type = 'veg' AND d.jain_friendly AND NOT 'peanut' = ANY(d.allergens)";
  nutty = await findDish(
    db,
    `r.city = 'Bengaluru' AND r.is_open AND d.veg_type = 'veg' AND 'peanut' = ANY(d.allergens)
     AND (SELECT count(*) FROM dishes d2 WHERE d2.restaurant_id = r.id AND ${safe.replaceAll("d.", "d2.")}) >= 2`,
  );
  plain = await findDish(db, `r.id = '${nutty.restaurant_id}' AND ${safe}`);
  second = await findDish(db, `r.id = '${nutty.restaurant_id}' AND ${safe} AND d.id <> '${plain.id}'`);
}, 60_000);

describe("rules at a shared table", () => {
  it("checks a dish against the person who eats it, not against the host", async () => {
    const { asha } = await seat({}, { Meher: { allergens: ["peanut"] }, Kabir: {} });
    await expect(add(asha, nutty.id, "Meher")).rejects.toEqual(code("ALLERGEN_CONFLICT"));
    await expect(add(asha, nutty.id, "Meher")).rejects.toThrow(/Meher must avoid/);
    const cart = await add(asha, nutty.id, " kabir ");
    expect(cart.items).toMatchObject([{ dish_id: nutty.id, for: "Kabir" }]);
    await expect(add(asha, nutty.id, "Aarav")).rejects.toThrow(/Asha, Meher, Kabir/);
  });

  it("refuses a shared dish that breaks one person's rule", async () => {
    const { asha } = await seat({}, { Meher: { allergens: ["peanut"] } });
    await expect(add(asha, nutty.id, "everyone")).rejects.toThrow(/Meher must avoid/);
    expect((await add(asha, plain.id, "Everyone")).items).toMatchObject([{ for: "everyone" }]);
  });

  it("blocks a shared dish that became unsafe because someone joined later or got an allergy", async () => {
    const { asha, invite, others } = await seat({}, { Kabir: {} });
    await add(asha, nutty.id, "everyone");
    const meher = await person("Meher", { allergens: ["peanut"] });
    await joinTable(db, meher.id, invite);
    expect((await viewCart(db, asha)).problems).toEqual([expect.stringMatching(/Meher must avoid/)]);
    await expect(previewOrder(db, asha.id)).rejects.toEqual(code("ALLERGEN_CONFLICT"));

    await leaveTable(db, meher.id);
    const { confirmation_id } = await previewOrder(db, asha.id);
    const { allergens, cart_problems } = await addAllergy(db, others[0]!.id, "peanuts");
    expect(allergens).toEqual(["peanut"]);
    expect(cart_problems).toEqual([expect.stringMatching(/Kabir must avoid/)]);
    await expect(placeOrder(db, asha.id, confirmation_id)).rejects.toEqual(code("ALLERGEN_CONFLICT"));
  });

  it("delivers to the host's city, whatever city a guest's profile says", async () => {
    const { others } = await seat({}, { Kabir: { city: "Mumbai" } });
    expect((await add(others[0]!, plain.id)).problems).toEqual([]);
  });
});

describe("the bill", () => {
  it("splits shared dishes in whole rupees that always add up to the total", async () => {
    const { asha, others } = await seat({}, { Meher: {}, Kabir: {} });
    const { price } = plain;
    try {
      for (const awkward of [100, 101, 200, 331]) {
        await db.query(`UPDATE dishes SET price = $2 WHERE id = $1`, [plain.id, awkward]);
        await addOnce(asha, plain.id, "everyone");
        await addOnce(others[1]!, second.id);
        const cart = await viewCart(db, asha);
        const amounts = cart.guests!.map((g) => g.amount);
        const each = Math.floor(awkward / 3);
        expect(amounts).toEqual([awkward - 2 * each, each, each + second.price]);
        expect(amounts.reduce((a, b) => a + b)).toBe(cart.total);
      }
    } finally {
      await db.query(`UPDATE dishes SET price = $2 WHERE id = $1`, [plain.id, price]);
    }
  });

  it("asks again when a guest's share is over their own budget, without revealing it", async () => {
    const { asha } = await seat({ budget: 5000 }, { Meher: { budget: 87 } });
    const cart = await add(asha, plain.id, "Meher");
    expect(cart.needs_extra_confirmation).toEqual(["OVER_BUDGET"]);
    const { confirmation_id } = await previewOrder(db, asha.id);
    const result = await placeOrder(db, asha.id, confirmation_id);
    if (result.status !== "RECONFIRMATION_REQUIRED") throw new Error("expected a second confirmation");
    expect(result.message).toContain("budget of Meher");
    expect(result.budget).toBe(5000);
    expect(JSON.stringify([cart, result, await tableView(db, asha)])).not.toMatch(/\b87\b/);
    expect((await placeOrder(db, asha.id, result.confirmation_id)).status).toBe("PLACED");
  });
});

describe("who may do what", () => {
  it("keeps the host's actions and other people's dishes away from a guest", async () => {
    const { asha, others } = await seat({}, { Meher: {}, Kabir: {} });
    const [meher] = others as [User, User];
    await add(asha, plain.id, "Kabir");
    await add(asha, plain.id, "everyone");
    const elsewhere = await findDish(db, `r.city = 'Bengaluru' AND r.is_open AND r.id <> '${plain.restaurant_id}'`);
    const attempts: Promise<unknown>[] = [
      previewOrder(db, meher.id),
      placeOrder(db, meher.id, "conf_x"),
      add(meher, second.id, "Kabir"),
      add(meher, second.id, "everyone"),
      updateCartItem(db, meher.id, { dish_id: plain.id, quantity: 0, for_guest: "Kabir" }),
      addToCart(db, meher.id, { dish_id: elsewhere.id, quantity: 1, replace_cart: true }),
      openTable(db, meher.id),
    ];
    for (const attempt of attempts) await expect(attempt).rejects.toEqual(code("FORBIDDEN"));
    await expect(add(meher, elsewhere.id)).rejects.toThrow(/Only Asha can switch/);
    expect((await add(meher, second.id, "meher")).items).toHaveLength(3);
    expect((await updateCartItem(db, meher.id, { dish_id: second.id, quantity: 0 })).items).toHaveLength(2);
    const switched = await addToCart(db, asha.id, { dish_id: elsewhere.id, quantity: 1, replace_cart: true });
    expect(switched.items).toMatchObject([{ dish_id: elsewhere.id, for: "Asha" }]);
  });

  it("makes the host preview again when a guest changed something", async () => {
    const { asha, others } = await seat({}, { Meher: {} });
    await add(asha, plain.id);
    const { confirmation_id } = await previewOrder(db, asha.id);
    await add(others[0]!, second.id);
    await expect(placeOrder(db, asha.id, confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
  });

  it("lets everyone at the table track the order, and only the host cancel it", async () => {
    const { asha, others } = await seat({}, { Meher: {}, Kabir: {} });
    const [meher, kabir] = others as [User, User];
    await add(meher, plain.id);
    await add(asha, second.id, "everyone");
    const { confirmation_id } = await previewOrder(db, asha.id);
    const placed = await placeOrder(db, asha.id, confirmation_id);
    if (placed.status !== "PLACED") throw new Error("expected an order");
    const { order_id } = placed.order;
    expect(new Set(placed.order.items.map((i) => i.for))).toEqual(new Set(["Meher", "everyone"]));
    expect(placed.order).toMatchObject({ address: "Asha's home", can_cancel: true });
    // Kabir only ate from the shared dish.
    expect(await trackOrder(db, kabir.id, order_id)).toMatchObject({ order_id, can_cancel: false });
    expect((await listOrders(db, kabir.id)).orders).toMatchObject([{ order_id }]);
    const view = await tableView(db, meher);
    expect(view.order?.order_id).toBe(order_id);
    expect(view.cart.items).toEqual([]);
    expect(view.invite_code).not.toBeNull();
    await expect(cancelOrder(db, meher.id, order_id)).rejects.toEqual(code("FORBIDDEN"));
    await expect(trackOrder(db, (await person("Aarav")).id, order_id)).rejects.toEqual(code("NOT_FOUND"));
    expect((await cancelOrder(db, asha.id, order_id)).status).toBe("CANCELLED");
  });
});

describe("sitting down and getting up", () => {
  it("shows someone alone as a table for one", async () => {
    const asha = await person("Asha");
    await add(asha, plain.id);
    const view = await tableView(db, asha);
    expect(view).toMatchObject({ invite_code: null, is_host: true, order: null });
    expect(view.seats).toMatchObject([{ name: "Asha", amount: plain.price, is_you: true, is_host: true }]);
    expect(view.cart.guests).toBeUndefined();
    expect(view.cart.items[0]).not.toHaveProperty("for");
  });

  it("empties the old cart on joining, and joining twice changes nothing", async () => {
    const { asha, invite } = await seat({}, {});
    expect(invite).toMatch(/^[a-hjkmnp-z2-9]{6}$/);
    expect((await openTable(db, asha.id)).code).toBe(invite);
    const meher = await person("Meher");
    await add(meher, second.id);
    await joinTable(db, meher.id, invite.toUpperCase());
    expect((await viewCart(db, meher)).items).toEqual([]);
    await add(meher, plain.id);
    await joinTable(db, meher.id, invite);
    expect((await viewCart(db, meher)).items).toHaveLength(1);
    expect((await tableView(db, asha)).seats.map((s) => s.name)).toEqual(["Asha", "Meher"]);
  });

  it("knows who already sits at the table behind an invite link", async () => {
    const [host, friend] = [await person("Asha"), await person("Ravi")];
    const { code: invite } = await openTable(db, host.id);
    expect(await sitsAt(db, host.id, invite)).toBe(true);
    expect(await sitsAt(db, friend.id, invite)).toBe(false);
    await joinTable(db, friend.id, invite);
    expect(await sitsAt(db, friend.id, invite)).toBe(true);
    await leaveTable(db, host.id);
    expect(await sitsAt(db, host.id, invite)).toBe(false);
  });

  it("refuses a taken name, a full table and a code nobody has", async () => {
    const { invite } = await seat({}, { Meher: {}, Kabir: {}, Aarav: {}, Zoya: {} });
    for (const name of ["meher", "Everyone"]) {
      await expect(joinTable(db, (await person(name)).id, invite)).rejects.toEqual(code("NAME_TAKEN"));
    }
    await joinTable(db, (await person("Tara")).id, invite);
    expect((await inviteView(db, invite)).seats_taken).toBe(MAX_SEATS);
    await expect(joinTable(db, (await person("Late")).id, invite)).rejects.toThrow(/full/);
    await expect(inviteView(db, "zzzzzz")).rejects.toEqual(code("NOT_FOUND"));
  });

  it("lets a guest take their dishes along, and closes when the host leaves", async () => {
    const { asha, invite, others } = await seat({}, { Meher: {}, Kabir: {} });
    const [meher, kabir] = others as [User, User];
    await add(asha, second.id, "everyone");
    await add(asha, second.id);
    await add(meher, plain.id);
    await add(kabir, plain.id);
    await leaveTable(db, meher.id);
    expect((await viewCart(db, meher)).items).toMatchObject([{ dish_id: plain.id }]);
    expect((await viewCart(db, asha)).guests).toHaveLength(2);

    await leaveTable(db, asha.id);
    expect((await viewCart(db, asha)).items).toMatchObject([{ dish_id: second.id, quantity: 1 }]);
    const view = await tableView(db, kabir);
    expect(view).toMatchObject({ invite_code: null, is_host: true });
    expect(view.cart.items).toHaveLength(1);
    await expect(joinTable(db, meher.id, invite)).rejects.toEqual(code("NOT_FOUND"));
    expect((await previewOrder(db, kabir.id)).address).toBe("Kabir's home");
  });

  it("closes a host's own table when they join another one", async () => {
    const first = await seat({}, { Meher: {} });
    const other = await seat({}, {});
    await db.query(`UPDATE users SET name = 'Zoya' WHERE id = $1`, [first.asha.id]);
    await joinTable(db, first.asha.id, other.invite);
    await expect(inviteView(db, first.invite)).rejects.toEqual(code("NOT_FOUND"));
    expect((await tableView(db, first.others[0]!)).seats).toHaveLength(1);
  });
});

describe("people the host orders for, such as a parent or a child", () => {
  it("seats them with their own rules, and checks every dish against the person who eats it", async () => {
    const asha = await person("Asha", { diet: "veg" });
    await add(asha, plain.id);
    await addPeople(db, asha.id, [{ name: "Mother", diet: "jain" }, { name: "Son", allergens: ["peanut"] }]);
    const cart = await viewCart(db, asha);
    expect(cart.guests).toMatchObject([
      { name: "Asha", diet: "veg", allergens: [] },
      { name: "Mother", diet: "jain", allergens: [] },
      // Nobody said what the son eats, so he eats like the host.
      { name: "Son", diet: "veg", allergens: ["peanut"] },
    ]);
    expect(cart.items).toMatchObject([{ dish_id: plain.id, for: "Asha" }]);
    await expect(add(asha, nutty.id, "Son")).rejects.toThrow(/Son must avoid/);
    await expect(add(asha, nutty.id, "everyone")).rejects.toThrow(/Son must avoid/);
    expect((await add(asha, second.id, "mother")).items).toHaveLength(2);
  });

  it("only makes the rules of somebody already seated stricter", async () => {
    const asha = await person("Asha");
    await addPeople(db, asha.id, [{ name: "Son", diet: "veg", allergens: ["peanut"] }]);
    await addPeople(db, asha.id, [{ name: "son", diet: "nonveg", allergens: ["egg"] }]);
    await addPeople(db, asha.id, [{ name: "Son" }]);
    const { guests } = await viewCart(db, asha);
    expect(guests).toHaveLength(2);
    expect(guests![1]).toMatchObject({ name: "Son", diet: "veg", allergens: ["egg", "peanut"] });
  });

  it("seats nobody when there is no chair, name or data for one of them", async () => {
    const { asha, others } = await seat({}, { Meher: {}, Kabir: {} });
    const four = ["A", "B", "C", "D"].map((name) => ({ name }));
    await expect(addPeople(db, asha.id, four)).rejects.toThrow(/seats 6/);
    await expect(addPeople(db, asha.id, [{ name: "Mother" }, { name: "Meher" }])).rejects.toEqual(code("NAME_TAKEN"));
    await expect(addPeople(db, asha.id, [{ name: "Mother", allergens: ["sesame"] }])).rejects.toThrow(/no data/);
    await expect(addPeople(db, asha.id, [{ name: "Mother" }, { name: "Me" }])).rejects.toThrow(/Asha already has a seat/);
    await expect(addPeople(db, others[0]!.id, [{ name: "Mother" }])).rejects.toEqual(code("FORBIDDEN"));
    expect((await viewCart(db, asha)).guests!.map((g) => g.name)).toEqual(["Asha", "Meher", "Kabir"]);
  });

  it("lets the host pay for them, so the host's budget counts their dishes too", async () => {
    const { asha, others } = await seat({ budget: plain.price + 1 }, { Meher: {} });
    await addPeople(db, asha.id, [{ name: "Mother" }]);
    await add(asha, plain.id);
    await add(asha, plain.id, "Meher");
    expect((await viewCart(db, asha)).needs_extra_confirmation).toEqual([]);
    const cart = await add(asha, plain.id, "Mother");
    expect(cart.guests!.map((g) => g.amount)).toEqual([2 * plain.price, plain.price, 0]);
    expect(cart.needs_extra_confirmation).toEqual(["OVER_BUDGET"]);
    expect((await tableView(db, others[0]!)).seats.map((s) => s.amount)).toEqual([2 * plain.price, plain.price, 0]);
  });

  it("makes the host preview again when somebody was added after the preview", async () => {
    const asha = await person("Asha");
    await add(asha, plain.id);
    const { confirmation_id } = await previewOrder(db, asha.id);
    await addPeople(db, asha.id, [{ name: "Mother" }]);
    await expect(placeOrder(db, asha.id, confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
    await add(asha, plain.id, "Mother");
    const placed = await placeOrder(db, asha.id, (await previewOrder(db, asha.id)).confirmation_id);
    expect(placed).toMatchObject({ status: "PLACED", order: { items: [{ for: "Asha" }, { for: "Mother" }] } });
    await removeGuest(db, asha.id, "Mother");
    expect((await viewCart(db, asha)).guests).toHaveLength(1);
  });
});

/** Puts the dish in the cart unless it is there already. */
async function addOnce(user: User, dish_id: string, for_guest?: string) {
  const there = (await viewCart(db, user)).items.some((i) => i.dish_id === dish_id);
  if (!there) await add(user, dish_id, for_guest);
}
