import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import { canCancel, simulationSpeed, statusAt, timeline, type OrderClock } from "../domain/lifecycle";
import { reconfirmReasons } from "../domain/rules";
import type { OrderPreview, OrderView, PlaceResult } from "../mcp/schemas";
import { checkedCart, viewCart } from "./cart";
import { lockUser, type User } from "./users";

export const CONFIRMATION_MINUTES = 10;

const newId = (prefix: string) => `${prefix}_${randomBytes(16).toString("base64url")}`;

/** Identifies exactly what the user agreed to: dishes, quantities, prices and address. */
function fingerprint(cart: Awaited<ReturnType<typeof checkedCart>>, user: User): string {
  const agreed = {
    items: cart.rows.map((r) => [r.dish_id, r.quantity, r.price]),
    address: user.address,
    city: user.city,
  };
  return createHash("sha256").update(JSON.stringify(agreed)).digest("hex");
}

/** Only the newest confirmation works: creating one deletes the user's unused ones. */
async function createConfirmation(tx: Db, userId: string, print: string, acknowledged: boolean) {
  await tx.query(`DELETE FROM confirmations WHERE user_id = $1 AND used_at IS NULL`, [userId]);
  const [row] = await tx.query<{ id: string; expires_at: Date }>(
    `INSERT INTO confirmations (id, user_id, fingerprint, acknowledged, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5)) RETURNING id, expires_at`,
    [newId("conf"), userId, print, acknowledged, CONFIRMATION_MINUTES],
  );
  return { confirmation_id: row!.id, expires_at: row!.expires_at.toISOString() };
}

export async function previewOrder(db: Db, userId: string): Promise<OrderPreview> {
  return db.tx(async (tx) => {
    const user = await lockUser(tx, userId);
    const cart = await checkedCart(tx, user);
    const confirmation = await createConfirmation(tx, user.id, fingerprint(cart, user), false);
    return { ...confirmation, address: user.address, cart: await viewCart(tx, user) };
  });
}

/**
 * Places the order only if the confirmation id is the user's own, unused,
 * unexpired, and still describes the current cart. Nothing the model says can
 * skip this, because the check is here and not in a prompt.
 *
 * Above Rs 2,000 or over budget, the first call places nothing. It returns a
 * new id, and only that id places the order, so the user is asked twice.
 */
export async function placeOrder(db: Db, userId: string, confirmationId: string): Promise<PlaceResult> {
  return db.tx(async (tx) => {
    const user = await lockUser(tx, userId);
    const [confirmation] = await tx.query<{
      fingerprint: string; acknowledged: boolean; expired: boolean; used_at: Date | null;
    }>(
      `SELECT fingerprint, acknowledged, used_at, expires_at <= now() AS expired
       FROM confirmations WHERE id = $1 AND user_id = $2`,
      [confirmationId, user.id],
    );
    if (!confirmation) {
      throw new AppError("CONFIRMATION_INVALID", "Unknown confirmation id. Call preview_order and ask the user first.");
    }
    if (confirmation.used_at) throw new AppError("CONFIRMATION_USED", "This confirmation id has already placed an order.");
    if (confirmation.expired) throw new AppError("CONFIRMATION_EXPIRED", "The confirmation has expired. Preview again.");

    const cart = await checkedCart(tx, user);
    const print = fingerprint(cart, user);
    if (print !== confirmation.fingerprint) {
      throw new AppError("CART_CHANGED", "The cart, prices or address changed after the preview. Preview again.");
    }

    const reasons = reconfirmReasons(cart.total, user.budget);
    if (reasons.length > 0 && !confirmation.acknowledged) {
      const next = await createConfirmation(tx, user.id, print, true);
      return {
        status: "RECONFIRMATION_REQUIRED",
        message: "Nothing was ordered yet. Tell the user why, ask again, and after a yes call place_order with this new confirmation_id.",
        reasons,
        total: cart.total,
        budget: user.budget,
        ...next,
      };
    }

    await tx.query(`UPDATE confirmations SET used_at = now() WHERE id = $1`, [confirmationId]);
    const orderId = newId("ord");
    await tx.query(
      `INSERT INTO orders (id, user_id, restaurant_id, confirmation_id, total, address, prep_minutes, travel_minutes, placed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        orderId, user.id, cart.restaurant_id, confirmationId, cart.total, user.address,
        cart.prep_minutes, cart.travel_minutes, new Date(),
      ],
    );
    // Copied from the rows that were just checked, so the items always add up to the total.
    await tx.query(
      `INSERT INTO order_items (order_id, eater_id, eater_name, dish_id, shared, name, price, quantity)
       SELECT $1, $2, $3, i.dish_id, false, i.name, i.price, i.quantity
       FROM jsonb_to_recordset($4::jsonb) AS i (dish_id text, name text, price integer, quantity integer)`,
      [orderId, user.id, user.name, JSON.stringify(cart.rows)],
    );
    await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    const order = await trackOrder(tx, user.id, orderId);
    return { status: "PLACED", message: `Order placed at ${order.restaurant.name}.`, order };
  });
}

interface OrderRow extends OrderClock {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  total: number;
  address: string;
}

const ORDER_SELECT = `
  SELECT o.id, o.restaurant_id, r.name AS restaurant_name, o.total, o.address,
         o.prep_minutes, o.travel_minutes, o.placed_at, o.cancelled_at
  FROM orders o JOIN restaurants r ON r.id = o.restaurant_id`;

function describe(order: OrderRow, now: Date) {
  const speed = simulationSpeed();
  const steps = timeline(order, speed);
  const status = statusAt(order, now, speed);
  const realMinutesLeft = (steps.at(-1)!.at.getTime() - now.getTime()) / 60_000;
  return {
    order_id: order.id,
    status,
    restaurant: { restaurant_id: order.restaurant_id, name: order.restaurant_name },
    total: order.total,
    address: order.address,
    placed_at: order.placed_at.toISOString(),
    eta_minutes: order.cancelled_at ? null : Math.max(0, Math.ceil(realMinutesLeft * speed)),
    can_cancel: canCancel(status),
    // A cancelled order never reaches its later steps, so they are left out.
    timeline: steps
      .filter((s) => !order.cancelled_at || s.at <= order.cancelled_at)
      .map((s) => ({ status: s.status, at: s.at.toISOString(), reached: s.at <= now })),
  };
}

export async function trackOrder(db: Db, userId: string, orderId: string, now = new Date()): Promise<OrderView> {
  const [order] = await db.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1 AND o.user_id = $2`, [orderId, userId]);
  if (!order) throw new AppError("NOT_FOUND", `No order with id ${orderId}.`);
  const items = await db.query<{ dish_id: string; name: string; price: number; quantity: number }>(
    `SELECT dish_id, name, price, quantity FROM order_items WHERE order_id = $1 ORDER BY dish_id`,
    [orderId],
  );
  return { ...describe(order, now), items };
}

export async function listOrders(db: Db, userId: string) {
  const orders = await db.query<OrderRow>(
    `${ORDER_SELECT} WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT 20`,
    [userId],
  );
  const now = new Date();
  return orders.map((order) => describe(order, now));
}

export async function cancelOrder(db: Db, userId: string, orderId: string, now = new Date()): Promise<OrderView> {
  return db.tx(async (tx) => {
    await lockUser(tx, userId);
    const { status, can_cancel } = await trackOrder(tx, userId, orderId, now);
    if (!can_cancel) throw new AppError("CANNOT_CANCEL", `The order is ${status} and can no longer be cancelled.`);
    await tx.query(`UPDATE orders SET cancelled_at = $2 WHERE id = $1`, [orderId, now]);
    return trackOrder(tx, userId, orderId, now);
  });
}
