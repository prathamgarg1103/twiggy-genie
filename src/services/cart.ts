import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import { travelMinutes } from "../domain/geo";
import {
  dishViolations, normalizeAllergens, reconfirmReasons, type Allergen, type ReconfirmReason, type VegType,
} from "../domain/rules";
import type { AllergyResult, CartView } from "../mcp/schemas";
import { assertHost, EVERYONE, lockParty, party, whoseDish, type Party } from "./table";
import type { User } from "./users";

interface DishRow {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  lat: number;
  lng: number;
  is_open: boolean;
}

interface CartRow extends DishRow {
  quantity: number;
  /** Who eats it. For a shared dish this is the host, and everyone eats it. */
  eater_id: string;
  eater_name: string;
  shared: boolean;
}

const DISH_SELECT = `
  SELECT d.id AS dish_id, d.name, d.veg_type, d.jain_friendly, d.allergens, d.price, d.prep_minutes,
         r.id AS restaurant_id, r.name AS restaurant_name, r.city AS restaurant_city, r.lat, r.lng, r.is_open`;

export const MAX_QUANTITY = 50;

/** Throws if this dish must not be ordered right now for the people who will eat it. */
function assertOrderable(dish: DishRow, eaters: User[]): void {
  const [violation] = eaters.flatMap((eater) => dishViolations(dish, eater));
  if (violation) throw new AppError(violation.code, violation.message);
  if (!dish.is_open) throw new AppError("RESTAURANT_CLOSED", `${dish.restaurant_name} is closed and cannot take orders.`);
}

/** A shared dish must be safe for everyone, any other dish only for the person who eats it. */
const eatersOf = (row: CartRow, members: User[]) =>
  row.shared ? members : members.filter((m) => m.id === row.eater_id);

/** The whole table's cart: one cart, because it becomes one order from one restaurant. */
const loadCart = (db: Db, members: User[]) =>
  db.query<CartRow>(
    `${DISH_SELECT}, c.quantity, c.shared, c.user_id AS eater_id, u.name AS eater_name
     FROM cart_items c JOIN users u ON u.id = c.user_id
     JOIN dishes d ON d.id = c.dish_id JOIN restaurants r ON r.id = d.restaurant_id
     WHERE c.user_id = ANY($1::uuid[]) ORDER BY d.id, c.shared, u.created_at, u.id`,
    [members.map((m) => m.id)],
  );

const priceOf = (rows: CartRow[]) => rows.reduce((sum, r) => sum + r.price * r.quantity, 0);

/**
 * Splits the bill. Everyone pays for their own dishes and an equal part of the shared ones, in whole rupees.
 * The host pays for the people they seated, and what does not divide, so the amounts always add up to the total.
 */
function bill(rows: CartRow[], { members }: Party) {
  const total = priceOf(rows);
  const shared = priceOf(rows.filter((r) => r.shared));
  const each = Math.floor(shared / members.length);
  const remainder = shared - each * members.length;
  const eaten = members.map((m) => priceOf(rows.filter((r) => !r.shared && r.eater_id === m.id)) + each);
  const treated = eaten.filter((_, i) => members[i]!.seated_by_host).reduce((sum, amount) => sum + amount, 0);
  const amounts = members.map((m, i) => {
    if (i === 0) return eaten[i]! + remainder + treated;
    return m.seated_by_host ? 0 : eaten[i]!;
  });
  const over = members.filter((m, i) => reconfirmReasons(amounts[i]!, m.budget).includes("OVER_BUDGET"));
  const reasons: ReconfirmReason[] = [
    ...reconfirmReasons(total, null),
    ...(over.length > 0 ? (["OVER_BUDGET"] as const) : []),
  ];
  return { total, amounts, reasons, over_budget: over.map((m) => m.name) };
}

const wrongCity = (row: CartRow, host: User) =>
  `${row.restaurant_name} is in ${row.restaurant_city} and does not deliver to ${host.city}.`;

// Dishes cook in parallel, so the slowest one sets the preparation time.
const prepMinutes = (rows: CartRow[]) => Math.max(...rows.map((r) => r.prep_minutes));

/** The cart as this user may see it, and each member's share in the order of `members`. */
export async function cartOf(db: Db, user: User, table: Party): Promise<{ cart: CartView; amounts: number[] }> {
  const { host, members } = table;
  const atTable = host.table_id !== null;
  const rows = await loadCart(db, members);
  const first = rows[0];
  const { total, amounts, reasons } = bill(rows, table);
  const problems = rows.flatMap((r) =>
    eatersOf(r, members).flatMap((eater) => dishViolations(r, eater).map((v) => v.message)),
  );
  if (first && !first.is_open) problems.push(`${first.restaurant_name} is closed and cannot take orders.`);
  if (first && first.restaurant_city !== host.city) problems.push(wrongCity(first, host));
  const cart: CartView = {
    restaurant: first ? { restaurant_id: first.restaurant_id, name: first.restaurant_name } : null,
    items: rows.map((r) => ({
      dish_id: r.dish_id,
      name: r.name,
      veg_type: r.veg_type,
      quantity: r.quantity,
      unit_price: r.price,
      line_total: r.price * r.quantity,
      ...(atTable && { for: r.shared ? EVERYONE : r.eater_name }),
    })),
    total,
    budget: user.budget,
    eta_minutes: first ? prepMinutes(rows) + travelMinutes(first, host) : null,
    needs_extra_confirmation: reasons,
    problems,
    // Other people's rules are shown because Genie needs them to choose. Their budgets are not.
    ...(atTable && {
      guests: members.map((m, i) => ({ name: m.name, diet: m.diet, allergens: m.allergens, amount: amounts[i]! })),
    }),
  };
  return { cart, amounts };
}

export async function viewCart(db: Db, user: User): Promise<CartView> {
  return (await cartOf(db, user, await party(db, user))).cart;
}

export interface AddInput {
  dish_id: string;
  quantity: number;
  replace_cart?: boolean;
  exclude_allergens?: string[];
  for_guest?: string;
}

export async function addToCart(db: Db, userId: string, input: AddInput): Promise<CartView> {
  return db.tx(async (tx) => {
    const { user, ...table } = await lockParty(tx, userId);
    const { host, members } = table;
    const { owner, shared } = whoseDish(user, table, input.for_guest);
    if (input.replace_cart) assertHost(user, table, "switch the restaurant");
    const [dish] = await tx.query<DishRow>(
      `${DISH_SELECT} FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = $1`,
      [input.dish_id],
    );
    if (!dish) throw new AppError("NOT_FOUND", `No dish with id ${input.dish_id}.`);
    const extra = normalizeAllergens(input.exclude_allergens ?? []);
    const eaters = shared ? members : [owner];
    assertOrderable(dish, eaters.map((eater) => ({ ...eater, allergens: [...eater.allergens, ...extra] })));

    if (input.replace_cart) {
      await tx.query(`DELETE FROM cart_items WHERE user_id = ANY($1::uuid[])`, [members.map((m) => m.id)]);
    }
    const cart = await loadCart(tx, members);
    const other = cart.find((item) => item.restaurant_id !== dish.restaurant_id);
    if (other) {
      throw new AppError(
        "CART_RESTAURANT_CONFLICT",
        `The cart has items from ${other.restaurant_name}. An order comes from one restaurant. ` +
          (user.id === host.id
            ? `Ask the user, then set replace_cart to true to start a new cart.`
            : `Choose a dish from there. Only ${host.name} can switch the restaurant.`),
      );
    }
    const same = cart.find((r) => r.dish_id === dish.dish_id && r.eater_id === owner.id && r.shared === shared);
    if ((same?.quantity ?? 0) + input.quantity > MAX_QUANTITY) {
      throw new AppError("INVALID_INPUT", `At most ${MAX_QUANTITY} of one dish per order.`);
    }
    await tx.query(
      `INSERT INTO cart_items (user_id, dish_id, shared, quantity) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, dish_id, shared) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,
      [owner.id, dish.dish_id, shared, input.quantity],
    );
    return viewCart(tx, user);
  });
}

/** Sets the exact quantity of a dish already in the cart. Zero removes it. */
export async function updateCartItem(
  db: Db,
  userId: string,
  input: { dish_id: string; quantity: number; for_guest?: string },
): Promise<CartView> {
  return db.tx(async (tx) => {
    const { user, ...table } = await lockParty(tx, userId);
    const { owner, shared } = whoseDish(user, table, input.for_guest);
    const key = [owner.id, input.dish_id, shared];
    const changed =
      input.quantity === 0
        ? await tx.query(
            `DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2 AND shared = $3 RETURNING dish_id`,
            key,
          )
        : await tx.query(
            `UPDATE cart_items SET quantity = $4 WHERE user_id = $1 AND dish_id = $2 AND shared = $3 RETURNING dish_id`,
            [...key, input.quantity],
          );
    if (changed.length === 0) {
      const whose = shared ? "a shared dish" : `one of ${owner.name}'s dishes`;
      throw new AppError("NOT_FOUND", `Dish ${input.dish_id} is not ${whose} in the cart. Check view_cart.`);
    }
    return viewCart(tx, user);
  });
}

/** Adds to the user's own allergies. There is no way back here: loosening a rule takes the profile page. */
export async function addAllergy(db: Db, userId: string, allergen: string): Promise<AllergyResult> {
  const added = normalizeAllergens([allergen]);
  if (added.length === 0) throw new AppError("INVALID_INPUT", "Name the allergen, for example peanut.");
  return db.tx(async (tx) => {
    const { user } = await lockParty(tx, userId);
    const allergens = [...new Set([...user.allergens, ...added])].sort();
    await tx.query(`UPDATE users SET allergens = $2 WHERE id = $1`, [user.id, allergens]);
    return { allergens, cart_problems: (await viewCart(tx, { ...user, allergens })).problems };
  });
}

/** Re-checks every rule for every plate. Preview and place_order both call this on the live cart. */
export async function checkedCart(tx: Db, table: Party) {
  const { host, members } = table;
  const rows = await loadCart(tx, members);
  const first = rows[0];
  if (!first) throw new AppError("CART_EMPTY", "The cart is empty.");
  for (const row of rows) assertOrderable(row, eatersOf(row, members));
  if (first.restaurant_city !== host.city) throw new AppError("OUT_OF_DELIVERY_AREA", wrongCity(first, host));
  return {
    ...bill(rows, table),
    rows,
    restaurant_id: first.restaurant_id,
    prep_minutes: prepMinutes(rows),
    travel_minutes: travelMinutes(first, host),
  };
}
