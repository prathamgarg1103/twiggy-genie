import { useState } from "react";
import type { CartItem, TableSideProps } from "@/components/contract";
import { Button, rupees, VegMark } from "@/components/ui";
import { useSettled } from "@/components/use-settled";
import { PREVIEW_REQUEST } from "@/src/genie/confirm";
import type { Seat } from "@/src/http/views";
import type { CartView, OrderView } from "@/src/mcp/schemas";
import css from "./bill.module.css";
import { breaksRule, eaterOf, EVERYONE, explain, keyOf, useArrivals, type Dish } from "./dishes";

/** Lines under the name of the person who eats them, yours first. Alone there are no names, just lines. */
function byEater<D extends Dish>(dishes: D[], you: Seat): { eater: string; title: string | null; dishes: D[] }[] {
  const eaters = [...new Set(dishes.map((dish) => eaterOf(dish, you)))];
  const shared = eaters.includes(EVERYONE);
  const people = eaters
    .filter((eater) => eater !== EVERYONE)
    .sort((a, b) => Number(b === you.name) - Number(a === you.name));
  return [...people, ...(shared ? [EVERYONE] : [])].map((eater) => ({
    eater,
    title: eaters.length === 1 && eater === you.name ? null : eater === EVERYONE ? "To share" : eater,
    dishes: dishes.filter((dish) => eaterOf(dish, you) === eater),
  }));
}

type CartBillProps = Pick<TableSideProps, "me" | "table" | "pending" | "busy" | "onSend" | "onQuantity">;

/** The bill of the cart: the lines, and a stub with the total and the one button. On a phone the stub stays in reach. */
export function CartBill({ me, table, pending, busy, onSend, onQuantity }: CartBillProps) {
  const { cart, seats } = table;
  const you = seats.find((seat) => seat.is_you)!;
  const host = seats.find((seat) => seat.is_host)!;
  const arrivals = useArrivals(cart.items.map((item) => keyOf(item, you)));
  const settled = useSettled(pending?.id);

  if (cart.items.length === 0) {
    return <p className={css.blank}>No bill yet. It starts with your first dish.</p>;
  }
  return (
    <>
      <section className={css.bill} aria-label="Bill">
        <h2 className={css.restaurant}>{cart.restaurant!.name}</h2>
        {cart.eta_minutes !== null && <p className={css.minutes}>about {cart.eta_minutes} min</p>}
        <Problems cart={cart} />
        {byEater(cart.items, you).map((group) => (
          <div key={group.eater} className={css.group}>
            {group.title && <h3>{group.title}</h3>}
            <ul>
              {group.dishes.map((item) => (
                <CartLine
                  key={keyOf(item, you)}
                  item={item}
                  isNew={arrivals.includes(keyOf(item, you))}
                  broken={breaksRule(item, cart.problems)}
                  onQuantity={table.is_host || group.eater === you.name ? onQuantity : null}
                />
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className={css.stub} aria-label="Total">
        <div className={css.sum} aria-live="polite">
          <p className={css.total}>
            <span>Total</span> {rupees(cart.total)}
          </p>
          {seats.length > 1 && <p>Your share {rupees(you.amount)}</p>}
          {cart.problems.length > 0 ? (
            <p className={css.over}>Can’t be ordered yet. See why on the bill.</p>
          ) : (
            me.budget !== null && <Budget spent={you.amount} budget={me.budget} />
          )}
        </div>
        {!table.is_host ? (
          <p className={css.waiting}>{host.name} orders for the table.</p>
        ) : pending ? (
          <Button disabled={busy || !settled} onClick={() => onSend("yes")}>
            Place order {rupees(pending.total)}
          </Button>
        ) : (
          <Button look="main" disabled={busy || cart.problems.length > 0} onClick={() => onSend(PREVIEW_REQUEST)}>
            Review order
          </Button>
        )}
      </section>
    </>
  );
}

function Budget({ spent, budget }: { spent: number; budget: number }) {
  if (spent > budget) {
    return (
      <p className={css.over}>
        {rupees(spent - budget)} over your {rupees(budget)} budget
      </p>
    );
  }
  return (
    <p>
      {rupees(budget - spent)} left of your {rupees(budget)}
    </p>
  );
}

function Problems({ cart }: { cart: CartView }) {
  return (
    <div role="alert">
      {cart.problems.length > 0 && (
        <div className={css.problems}>
          <p>Not yet</p>
          <ul>
            {cart.problems.map((problem, i) => (
              <li key={i}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function CartLine({
  item,
  isNew,
  broken,
  onQuantity,
}: {
  item: CartItem;
  isNew: boolean;
  broken: boolean;
  /** Null when this is somebody else's dish and you may only look at it. */
  onQuantity: TableSideProps["onQuantity"] | null;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(quantity: number) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onQuantity!(item, quantity);
    } catch (failure) {
      setError(explain(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className={`${css.line} ${isNew ? css.printing : ""} ${broken ? css.brokenLine : ""}`}>
      <VegMark type={item.veg_type} />
      <span className={css.dish}>
        {!onQuantity && item.quantity > 1 && `${item.quantity} × `}
        {item.name}
      </span>
      <span className={css.price}>{rupees(item.line_total)}</span>
      {onQuantity && (
        <span className={css.stepper} role="group" aria-label={`Quantity of ${item.name}`} aria-busy={saving}>
          <button
            type="button"
            aria-label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
            onClick={() => change(item.quantity - 1)}
          >
            −
          </button>
          <span aria-live="polite">{item.quantity}</span>
          <button type="button" aria-label={`One more ${item.name}`} onClick={() => change(item.quantity + 1)}>
            +
          </button>
        </span>
      )}
      {error && (
        <span className={css.error} role="alert">
          {error}
        </span>
      )}
    </li>
  );
}

const STATUS: Record<OrderView["status"], string> = {
  PLACED: "Order placed",
  ACCEPTED: "Accepted",
  PREPARING: "Cooking",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

function howLong({ status, eta_minutes, address }: OrderView): string {
  if (status === "CANCELLED") return "This order will not be delivered.";
  if (status === "DELIVERED") return `Delivered to ${address}.`;
  return `About ${eta_minutes} min to go, to ${address}.`;
}

/** The same paper after ordering: nothing can be changed any more, and a rubber stamp says where the food is. */
export function OrderBill({ order, you, isNewStatus }: { order: OrderView; you: Seat; isNewStatus: boolean }) {
  return (
    <section className={`${css.bill} ${css.ordered}`} aria-label="Your order">
      <h2 className={css.restaurant}>{order.restaurant.name}</h2>
      {byEater(order.items, you).map((group) => (
        <div key={group.eater} className={css.group}>
          {group.title && <h3>{group.title}</h3>}
          <ul>
            {group.dishes.map((item) => (
              <li key={item.dish_id} className={css.orderedLine}>
                <span className={css.dish}>
                  {item.quantity} × {item.name}
                </span>
                <span className={css.price}>{rupees(item.price * item.quantity)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className={css.total}>
        <span>Total</span> {rupees(order.total)}
      </p>
      <div role="status">
        <p key={order.status} className={`${css.stamp} ${isNewStatus ? css.stamping : ""}`} data-status={order.status}>
          {STATUS[order.status]}
        </p>
        <p className={css.smallPrint}>{howLong(order)}</p>
      </div>
    </section>
  );
}

/** What is left of the last order once a new bill has started. */
export function OrderSlip({ order }: { order: OrderView }) {
  const isMoving = order.status !== "DELIVERED" && order.status !== "CANCELLED";
  return (
    <p className={css.slip} role="status">
      <strong>{STATUS[order.status]}</strong> {order.restaurant.name}, {rupees(order.total)}
      {isMoving && `, about ${order.eta_minutes} min to go`}
    </p>
  );
}
