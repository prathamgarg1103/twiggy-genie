import { createHash, randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import { canCancel, simulationSpeed, statusAt, timeline, type OrderClock } from "../domain/lifecycle";
import { HIGH_VALUE_LIMIT } from "../domain/rules";
import type { OrderHistory, OrderPreview, OrderView, PlaceResult } from "../mcp/schemas";
import { checkedCart, viewCart } from "./cart";
import { assertHost, EVERYONE, lockParty, type Party } from "./table";
import { lockUser } from "./users";

export const CONFIRMATION_MINUTES = 10;

const newId = (prefix: string) => `${prefix}_${randomBytes(16).toString("base64url")}`;

type CheckedCart = Awaited<ReturnType<typeof checkedCart>>;

/** Identifies exactly what was agreed to: whose dishes, quantities, prices, address, people and budgets. */
function fingerprint(cart: CheckedCart, { host, members }: Party): string {
  const agreed = {
    items: cart.rows.map((r) => [r.dish_id, r.eater_id, r.shared, r.quantity, r.price]),
    people: members.map((m) => [m.id, m.budget]),
    address: host.address,
    city: host.city,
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
    const { user, ...table } = await lockParty(tx, userId);
    assertHost(user, table, "order");
    const cart = await checkedCart(tx, table);
    const confirmation = await createConfirmation(tx, user.id, fingerprint(cart, table), false);
    return { ...confirmation, address: user.address, cart: await viewCart(tx, user) };
  });
}

/** Says why a second yes is needed. Names whose share is too high, but never what their budget is. */
function reconfirmText(cart: CheckedCart, newId: string): string {
  const why = cart.reasons.map((reason) =>
    reason === "ABOVE_2000"
      ? `The total of Rs ${cart.total} is above Rs ${HIGH_VALUE_LIMIT}.`
      : `This is over the budget of ${cart.over_budget.join(" and ")}.`,
  );
  return (
    `Nothing was ordered yet. ${why.join(" ")} Tell the user this and ask again. ` +
    `After a new yes, call place_order with the new confirmation_id ${newId}. The earlier id no longer works.`
  );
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
    const { user, ...table } = await lockParty(tx, userId);
    assertHost(user, table, "order");
    // clock_timestamp() is the time now. now() is when the transaction began, before it waited for the lock.
    const [confirmation] = await tx.query<{
      fingerprint: string; acknowledged: boolean; expired: boolean; order_id: string | null;
    }>(
      `SELECT c.fingerprint, c.acknowledged, c.expires_at <= clock_timestamp() AS expired, o.id AS order_id
       FROM confirmations c LEFT JOIN orders o ON o.confirmation_id = c.id
       WHERE c.id = $1 AND c.user_id = $2`,
      [confirmationId, user.id],
    );
    if (!confirmation) {
      throw new AppError(
        "CONFIRMATION_INVALID",
        "This confirmation id is unknown or was replaced by a newer one. If place_order answered " +
          "RECONFIRMATION_REQUIRED, use the confirmation_id from that answer. Otherwise call preview_order, " +
          "show the result and ask the user.",
      );
    }
    if (confirmation.order_id) {
      throw new AppError(
        "CONFIRMATION_USED",
        `This confirmation id already placed order ${confirmation.order_id}. Do not order again. Use track_order to see it.`,
      );
    }
    if (confirmation.expired) throw new AppError("CONFIRMATION_EXPIRED", "The confirmation has expired. Preview again.");

    const cart = await checkedCart(tx, table);
    const print = fingerprint(cart, table);
    if (print !== confirmation.fingerprint) {
      throw new AppError(
        "CART_CHANGED",
        "The cart, prices, address, budget or people at the table changed after the preview. Preview again.",
      );
    }

    if (cart.reasons.length > 0 && !confirmation.acknowledged) {
      const next = await createConfirmation(tx, user.id, print, true);
      return {
        status: "RECONFIRMATION_REQUIRED",
        message: reconfirmText(cart, next.confirmation_id),
        reasons: cart.reasons,
        total: cart.total,
        budget: user.budget,
        ...next,
      };
    }

    await tx.query(`UPDATE confirmations SET used_at = now() WHERE id = $1`, [confirmationId]);
    const orderId = newId("ord");
    await tx.query(
      `INSERT INTO orders (id, user_id, restaurant_id, table_id, confirmation_id, total, address,
                           prep_minutes, travel_minutes, placed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        orderId, user.id, cart.restaurant_id, table.host.table_id, confirmationId, cart.total, user.address,
        cart.prep_minutes, cart.travel_minutes, new Date(),
      ],
    );
    // Copied from the rows that were just checked, so the items always add up to the total.
    await tx.query(
      `INSERT INTO order_items (order_id, eater_id, eater_name, dish_id, shared, name, price, quantity)
       SELECT $1, i.eater_id, i.eater_name, i.dish_id, i.shared, i.name, i.price, i.quantity
       FROM jsonb_to_recordset($2::jsonb) AS i
         (eater_id uuid, eater_name text, dish_id text, shared boolean, name text, price integer, quantity integer)`,
      [orderId, JSON.stringify(cart.rows)],
    );
    await tx.query(`DELETE FROM cart_items WHERE user_id = ANY($1::uuid[])`, [table.members.map((m) => m.id)]);
    const order = await trackOrder(tx, user.id, orderId);
    return { status: "PLACED", message: `Order placed at ${order.restaurant.name}.`, order };
  });
}

interface OrderRow extends OrderClock {
  id: string;
  user_id: string;
  table_id: string | null;
  restaurant_id: string;
  restaurant_name: string;
  total: number;
  address: string;
}

/** $1 is the user. An order is visible to whoever placed it, ate from it, or sat at its table last. */
const VISIBLE_ORDERS = `
  SELECT o.id, o.user_id, o.table_id, o.restaurant_id, r.name AS restaurant_name, o.total, o.address,
         o.prep_minutes, o.travel_minutes, o.placed_at, o.cancelled_at
  FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
  WHERE (o.user_id = $1
         OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.eater_id = $1)
         OR o.table_id = (SELECT table_id FROM users WHERE id = $1))`;

function describe(order: OrderRow, userId: string, now: Date) {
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
    can_cancel: order.user_id === userId && canCancel(status),
    // A cancelled order never reaches its later steps, so they are left out.
    timeline: steps
      .filter((s) => !order.cancelled_at || s.at <= order.cancelled_at)
      .map((s) => ({ status: s.status, at: s.at.toISOString(), reached: s.at <= now })),
  };
}

export async function trackOrder(db: Db, userId: string, orderId: string, now = new Date()): Promise<OrderView> {
  const [order] = await db.query<OrderRow>(`${VISIBLE_ORDERS} AND o.id = $2`, [userId, orderId]);
  if (!order) throw new AppError("NOT_FOUND", `No order with id ${orderId}.`);
  const items = await db.query<{
    dish_id: string; name: string; price: number; quantity: number; shared: boolean; eater_name: string;
  }>(
    `SELECT dish_id, name, price, quantity, shared, eater_name
     FROM order_items WHERE order_id = $1 ORDER BY dish_id, shared, eater_name`,
    [orderId],
  );
  return {
    ...describe(order, userId, now),
    items: items.map(({ shared, eater_name, ...item }) => ({
      ...item,
      ...(order.table_id && { for: shared ? EVERYONE : eater_name }),
    })),
  };
}

/** The newest order placed from this table, or the user's own newest when they sit at none. */
export async function newestOrder(db: Db, userId: string, tableId: string | null): Promise<OrderView | null> {
  const [newest] = await db.query<{ id: string }>(
    `SELECT id FROM orders WHERE CASE WHEN $2::uuid IS NULL THEN user_id = $1 ELSE table_id = $2 END
     ORDER BY placed_at DESC LIMIT 1`,
    [userId, tableId],
  );
  return newest ? trackOrder(db, userId, newest.id) : null;
}

/** What was in these orders. The same dish on two plates is added up. */
async function dishesOf(db: Db, orderIds: string[]) {
  const rows = await db.query<{ order_id: string; dish_id: string; name: string; quantity: number }>(
    `SELECT order_id, dish_id, name, sum(quantity)::int AS quantity FROM order_items
     WHERE order_id = ANY($1) GROUP BY order_id, dish_id, name ORDER BY dish_id`,
    [orderIds],
  );
  return (orderId: string) => rows.filter((r) => r.order_id === orderId).map(({ order_id: _, ...dish }) => dish);
}

/**
 * The exact dishes and quantities this user ordered most often alone, at least twice.
 * Cancelled orders do not count, and the newest wins a tie.
 */
async function usualOrder(db: Db, userId: string): Promise<OrderHistory["usual"]> {
  const [usual] = await db.query<{ latest: string; times: number; restaurant_id: string; name: string }>(
    `WITH past AS (
       SELECT o.id, o.restaurant_id, o.placed_at,
              (SELECT string_agg(i.dish_id || ' x' || i.quantity, ', ' ORDER BY i.dish_id)
               FROM order_items i WHERE i.order_id = o.id) AS dishes
       FROM orders o WHERE o.user_id = $1 AND o.table_id IS NULL AND o.cancelled_at IS NULL)
     SELECT (array_agg(past.id ORDER BY placed_at DESC))[1] AS latest, count(*)::int AS times, restaurant_id, r.name
     FROM past JOIN restaurants r ON r.id = restaurant_id
     GROUP BY dishes, restaurant_id, r.name HAVING count(*) >= 2
     ORDER BY count(*) DESC, max(placed_at) DESC LIMIT 1`,
    [userId],
  );
  if (!usual) return null;
  const dishes = await dishesOf(db, [usual.latest]);
  return {
    restaurant: { restaurant_id: usual.restaurant_id, name: usual.name },
    items: dishes(usual.latest),
    times_ordered: usual.times,
  };
}

export async function listOrders(db: Db, userId: string): Promise<OrderHistory> {
  const orders = await db.query<OrderRow>(`${VISIBLE_ORDERS} ORDER BY o.placed_at DESC LIMIT 20`, [userId]);
  const dishes = await dishesOf(db, orders.map((o) => o.id));
  const now = new Date();
  return {
    orders: orders.map((order) => {
      const { order_id, status, restaurant, total, placed_at } = describe(order, userId, now);
      return { order_id, status, restaurant, total, placed_at, items: dishes(order.id) };
    }),
    usual: await usualOrder(db, userId),
  };
}

/** Only the person who placed the order can cancel it. Everyone else at the table can just watch it. */
export async function cancelOrder(db: Db, userId: string, orderId: string, now = new Date()): Promise<OrderView> {
  return db.tx(async (tx) => {
    await lockUser(tx, userId);
    const { status, can_cancel } = await trackOrder(tx, userId, orderId, now);
    if (!can_cancel) {
      const [own] = await tx.query(`SELECT id FROM orders WHERE id = $1 AND user_id = $2`, [orderId, userId]);
      if (!own) throw new AppError("FORBIDDEN", "Only the person who placed this order can cancel it.");
      throw new AppError("CANNOT_CANCEL", `The order is ${status} and can no longer be cancelled.`);
    }
    await tx.query(`UPDATE orders SET cancelled_at = $2 WHERE id = $1`, [orderId, now]);
    return trackOrder(tx, userId, orderId, now);
  });
}

const LONGEST_WAIT_MS = 5000;

/**
 * Yields the order now and again at every change of status, until it is delivered or cancelled.
 * The next step's time is known, so it sleeps until then. A cancellation can come at any
 * moment, so it looks again after five seconds at the latest.
 */
export async function* watchOrder(
  db: Db,
  userId: string,
  orderId: string,
  signal: AbortSignal,
): AsyncGenerator<OrderView> {
  let last: OrderView["status"] | undefined;
  while (!signal.aborted) {
    const order = await trackOrder(db, userId, orderId);
    if (order.status !== last) yield order;
    last = order.status;
    const next = order.timeline.find((step) => !step.reached);
    if (order.status === "CANCELLED" || !next) return;
    await sleep(Math.min(LONGEST_WAIT_MS, Math.max(1, Date.parse(next.at) - Date.now())));
  }
}
