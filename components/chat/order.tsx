import { useEffect, useState, type ReactNode } from "react";
import { isRefusal, type GenieMessage } from "@/src/genie/types";
import type { CartView, OrderPreview, OrderView, PlaceResult } from "@/src/mcp/schemas";
import { ApiError } from "../api";
import type { ChatProps } from "../contract";
import { Button, rupees, VegMark } from "../ui";
import { useSettled } from "../use-settled";
import css from "./order.module.css";
import { STATUS } from "./trace";

type Reconfirm = Extract<PlaceResult, { status: "RECONFIRMATION_REQUIRED" }>;
/** What an order ticket needs from the chat around it. */
export type OrderContext = Pick<ChatProps, "table" | "messages" | "pending" | "orders" | "onSend" | "onCancel"> & { busy: boolean };

/** The current time, once a second. Null on the server, whose clock is not the user's. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Every confirmation id shown in this chat, oldest first, and what each used one led to. */
function confirmations(messages: GenieMessage[]) {
  const shown: string[] = [];
  const used = new Map<string, PlaceResult["status"]>();
  for (const part of messages.flatMap((message) => message.parts)) {
    if (part.type === "tool-preview_order" && part.state === "output-available" && !isRefusal(part.output)) {
      shown.push(part.output.confirmation_id);
    }
    if (part.type === "tool-place_order" && part.state === "output-available" && !isRefusal(part.output)) {
      used.set(part.input.confirmation_id, part.output.status);
      if (part.output.status === "RECONFIRMATION_REQUIRED") shown.push(part.output.confirmation_id);
    }
  }
  return { newest: shown.at(-1), used };
}

/** Why a ticket can no longer be used, or null while it still can. */
function whyTornOff(id: string, secondsLeft: number | null, { messages, pending, busy }: OrderContext): string | null {
  const { newest, used } = confirmations(messages);
  if (used.get(id) === "PLACED") return "Ordered.";
  if (used.get(id) === "RECONFIRMATION_REQUIRED") return "You said yes. There is one more question below.";
  if (id !== newest) return "Replaced by a newer one.";
  if (secondsLeft !== null && secondsLeft <= 0) return "Expired. Ask Genie to show it again.";
  // While Genie replies nothing is pending, but this ticket may be again in a moment.
  if (!busy && pending?.id !== id) return "The order has moved on. Ask Genie to show it again.";
  return null;
}

/** The part you tear off: the button, or the reason there is none. */
function Stub(props: { id: string; expires_at: string; label: string; context: OrderContext }) {
  const now = useNow();
  const { id, context } = props;
  const isPending = context.pending?.id === id;
  const settled = useSettled(isPending ? id : undefined);
  // The clocks of server and user can differ by a few seconds, and 10:05 of 10 minutes would look odd.
  const secondsLeft = now === null ? null : Math.min(600, Math.ceil((Date.parse(props.expires_at) - now) / 1000));
  const tornOff = whyTornOff(id, secondsLeft, context);
  if (tornOff !== null) return <p className={css.tornOff}>{tornOff}</p>;
  return (
    <div className={css.stub}>
      <Button look="main" disabled={!isPending || !settled} onClick={() => context.onSend("yes")}>
        {props.label}
      </Button>
      <p>
        Good for{" "}
        <time>
          {secondsLeft !== null && `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`}
        </time>
      </p>
    </div>
  );
}

export function OrderTicket({ preview, context }: { preview: OrderPreview; context: OrderContext }) {
  const { cart, address, confirmation_id, expires_at } = preview;
  return (
    <section className={css.order} aria-label="Order to confirm">
      <div className={css.sheet}>
        <h3>{cart.restaurant?.name}</h3>
        <Items cart={cart} />
        <p className={css.total}>
          <span>Total</span>
          <span>{rupees(cart.total)}</span>
        </p>
        <dl className={css.facts}>
          <dt>To</dt>
          <dd>{address}</dd>
          <dt>In</dt>
          <dd>about {cart.eta_minutes} minutes</dd>
        </dl>
      </div>
      <Stub id={confirmation_id} expires_at={expires_at} label={`Place order ${rupees(cart.total)}`} context={context} />
    </section>
  );
}

/** At a shared table the dishes are grouped by who eats them, with what each person pays. */
function Items({ cart }: { cart: CartView }) {
  if (!cart.guests) return <ItemList items={cart.items} />;
  const people = [...cart.guests.map((guest) => guest.name), "everyone"];
  return people.map((person) => {
    const items = cart.items.filter((item) => item.for === person);
    const guest = cart.guests?.find((g) => g.name === person);
    if (items.length === 0) return null;
    return (
      <div key={person} className={css.person}>
        <p>
          <strong>{guest ? guest.name : "To share"}</strong>
          {guest && guest.amount > 0 && <span>pays {rupees(guest.amount)}</span>}
        </p>
        <ItemList items={items} />
      </div>
    );
  });
}

function ItemList({ items }: { items: CartView["items"] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.dish_id} className={css.item}>
          <VegMark type={item.veg_type} />
          <span>
            {item.quantity} × {item.name}
          </span>
          <span>{rupees(item.line_total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The first yes was not enough: the order is large, or over a budget. */
export function SecondQuestion({ result, context }: { result: Reconfirm; context: OrderContext }) {
  const friendsPay = context.table.seats.some((seat) => !seat.is_host && seat.amount > 0);
  return (
    <section className={`${css.order} ${css.second}`} aria-label="Second question before ordering">
      <div className={css.sheet}>
        <h3>Nothing is ordered yet</h3>
        <ul className={css.reasons}>
          {result.reasons.includes("ABOVE_2000") && <li>It costs more than {rupees(2000)}.</li>}
          {result.reasons.includes("OVER_BUDGET") && (
            <li>
              {friendsPay || result.budget === null
                ? "Someone’s share is over their own budget."
                : `It is over your ${rupees(result.budget)} budget.`}
            </li>
          )}
        </ul>
        <p className={css.total}>
          <span>Total</span>
          <span>{rupees(result.total)}</span>
        </p>
      </div>
      <Stub id={result.confirmation_id} expires_at={result.expires_at} label="Yes, place it" context={context} />
    </section>
  );
}

/** The placed order on its way from the kitchen to the table. */
export function OrderCard({ placed, context }: { placed: OrderView; context: OrderContext }) {
  const { orders, busy, onCancel } = context;
  const [cancelling, setCancelling] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const live = orders.find((order) => order.order_id === placed.order_id);
  // Only the latest few orders are kept up to date, so an older one must not pretend to be.
  const isOld = !live && orders.some((order) => order.placed_at > placed.placed_at);
  const order = live ?? placed;

  async function cancel() {
    setCancelling(true);
    setFailure(null);
    try {
      await onCancel(order.order_id);
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : "Could not reach Twiggy. Try again.");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className={css.card} aria-label={`Order from ${order.restaurant.name}`}>
      <h3>
        {order.restaurant.name} <span>{rupees(order.total)}</span>
      </h3>
      {isOld ? <p>An earlier order. Ask Genie what became of it.</p> : <Progress order={order} />}
      {live?.can_cancel && (
        <Button disabled={busy || cancelling} onClick={cancel}>
          Cancel order
        </Button>
      )}
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}

function Progress({ order }: { order: OrderView }): ReactNode {
  if (order.status === "CANCELLED") return <p role="status">Cancelled. This order is not coming.</p>;
  return (
    <>
      <p className={css.eta} role="status">
        {order.status === "DELIVERED" ? "Delivered. Eat while it is hot." : `${STATUS[order.status]}. About ${order.eta_minutes} minutes left.`}
      </p>
      <ol className={css.stages}>
        {order.timeline.map((stage) => (
          <li key={stage.status} data-reached={stage.reached} aria-current={stage.status === order.status ? "step" : undefined}>
            {STATUS[stage.status]}
          </li>
        ))}
      </ol>
      <p className={css.small}>This is a demo: the kitchen clock runs faster than real life.</p>
    </>
  );
}
