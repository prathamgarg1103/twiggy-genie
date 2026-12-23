import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import type { CartView } from "../mcp/schemas";
import { travelMinutes } from "../domain/geo";
import { dishViolations, reconfirmReasons, type Allergen, type VegType } from "../domain/rules";
import { lockUser, type User } from "./users";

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

const DISH_SELECT = `
  SELECT d.id AS dish_id, d.name, d.veg_type, d.jain_friendly, d.allergens, d.price, d.prep_minutes,
         r.id AS restaurant_id, r.name AS restaurant_name, r.city AS restaurant_city, r.lat, r.lng, r.is_open`;

export const MAX_QUANTITY = 50;

/** Throws if this dish must not be ordered by this user right now. */
function assertOrderable(dish: DishRow, user: User): void {
  const [violation] = dishViolations(dish, user);
  if (violation) throw new AppError(violation.code, violation.message);
  if (!dish.is_open) throw new AppError("RESTAURANT_CLOSED", `${dish.restaurant_name} is closed and cannot take orders.`);
}

const loadCart = (db: Db, userId: string) =>
  db.query<DishRow & { quantity: number }>(
    `${DISH_SELECT}, c.quantity
     FROM cart_items c JOIN dishes d ON d.id = c.dish_id JOIN restaurants r ON r.id = d.restaurant_id
     WHERE c.user_id = $1 ORDER BY d.id`,
    [userId],
  );

export async function viewCart(db: Db, user: User): Promise<CartView> {
  const rows = await loadCart(db, user.id);
  const first = rows[0];
  const total = rows.reduce((sum, r) => sum + r.price * r.quantity, 0);
  const problems = rows.flatMap((r) => dishViolations(r, user).map((v) => v.message));
  if (first && !first.is_open) problems.push(`${first.restaurant_name} is closed and cannot take orders.`);
  if (first && first.restaurant_city !== user.city) {
    problems.push(`${first.restaurant_name} is in ${first.restaurant_city} and does not deliver to ${user.city}.`);
  }
  return {
    restaurant: first ? { restaurant_id: first.restaurant_id, name: first.restaurant_name } : null,
    items: rows.map((r) => ({
      dish_id: r.dish_id,
      name: r.name,
      veg_type: r.veg_type,
      quantity: r.quantity,
      unit_price: r.price,
      line_total: r.price * r.quantity,
    })),
    total,
    budget: user.budget,
    // Dishes cook in parallel, so the slowest one sets the preparation time.
    eta_minutes: first ? Math.max(...rows.map((r) => r.prep_minutes)) + travelMinutes(first, user) : null,
    needs_extra_confirmation: reconfirmReasons(total, user.budget),
    problems,
  };
}

export async function addToCart(
  db: Db,
  userId: string,
  input: { dish_id: string; quantity: number; replace_cart: boolean },
): Promise<CartView> {
  return db.tx(async (tx) => {
    const user = await lockUser(tx, userId);
    const [dish] = await tx.query<DishRow>(
      `${DISH_SELECT} FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE d.id = $1`,
      [input.dish_id],
    );
    if (!dish) throw new AppError("NOT_FOUND", `No dish with id ${input.dish_id}.`);
    assertOrderable(dish, user);

    if (input.replace_cart) await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    const cart = await loadCart(tx, user.id);
    const other = cart.find((item) => item.restaurant_id !== dish.restaurant_id);
    if (other) {
      throw new AppError(
        "CART_RESTAURANT_CONFLICT",
        `The cart has items from ${other.restaurant_name}. An order comes from one restaurant. ` +
          `Ask the user, then set replace_cart to true to start a new cart.`,
      );
    }
    const already = cart.find((item) => item.dish_id === dish.dish_id)?.quantity ?? 0;
    if (already + input.quantity > MAX_QUANTITY) {
      throw new AppError("INVALID_INPUT", `At most ${MAX_QUANTITY} of one dish per order.`);
    }
    await tx.query(
      `INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, dish_id, shared) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,
      [user.id, dish.dish_id, input.quantity],
    );
    return viewCart(tx, user);
  });
}

/** Sets the exact quantity of a dish already in the cart. Zero removes it. */
export async function updateCartItem(
  db: Db,
  userId: string,
  input: { dish_id: string; quantity: number },
): Promise<CartView> {
  return db.tx(async (tx) => {
    const user = await lockUser(tx, userId);
    const changed =
      input.quantity === 0
        ? await tx.query(`DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2 RETURNING dish_id`, [
            user.id,
            input.dish_id,
          ])
        : await tx.query(
            `UPDATE cart_items SET quantity = $3 WHERE user_id = $1 AND dish_id = $2 RETURNING dish_id`,
            [user.id, input.dish_id, input.quantity],
          );
    if (changed.length === 0) throw new AppError("NOT_FOUND", `Dish ${input.dish_id} is not in the cart.`);
    return viewCart(tx, user);
  });
}

/** Re-checks every rule. Preview and place_order both call this on the live cart. */
export async function checkedCart(tx: Db, user: User) {
  const rows = await loadCart(tx, user.id);
  const first = rows[0];
  if (!first) throw new AppError("CART_EMPTY", "The cart is empty.");
  for (const row of rows) assertOrderable(row, user);
  if (first.restaurant_city !== user.city) {
    throw new AppError(
      "OUT_OF_DELIVERY_AREA",
      `${first.restaurant_name} is in ${first.restaurant_city} and does not deliver to ${user.city}.`,
    );
  }
  return {
    rows,
    restaurant_id: first.restaurant_id,
    total: rows.reduce((sum, r) => sum + r.price * r.quantity, 0),
    prep_minutes: Math.max(...rows.map((r) => r.prep_minutes)),
    travel_minutes: travelMinutes(first, user),
  };
}
