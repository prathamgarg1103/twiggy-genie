"use client";

import type { TableSideProps } from "@/components/contract";
import { CartBill, OrderBill, OrderSlip } from "./bill";
import { useArrivals } from "./dishes";
import { FarSide } from "./far-side";
import { Scene } from "./scene";
import css from "./table-side.module.css";

/** The right half of the app: the table seen from above, and the bill lying on it. */
export function TableSide(props: TableSideProps) {
  const { me, table, pending, order, busy, onSend, onQuantity, onInvite, onSeat, onLeave, onRemoveGuest } = props;
  const { cart, seats } = table;
  const you = seats.find((seat) => seat.is_you)!;
  // Ordering empties the cart, so a cart with dishes in it is always a newer meal than the order.
  const ordered = cart.items.length === 0 ? order : null;
  const isCooking = ordered !== null && ordered.status !== "DELIVERED" && ordered.status !== "CANCELLED";
  const isNewStatus = useArrivals(order ? [`${order.order_id}/${order.status}`] : []).length > 0;

  return (
    <div className={css.side}>
      <FarSide table={table} onInvite={onInvite} onSeat={onSeat} onLeave={onLeave} onRemoveGuest={onRemoveGuest}>
        <div className={css.table}>
          <Scene
            seats={seats}
            dishes={ordered?.status === "DELIVERED" ? ordered.items : cart.items}
            problems={cart.problems}
            emptyPlate={isCooking ? "The kitchen has your order" : "Tell Genie what you feel like eating"}
          />
          <div className={css.papers}>
            {ordered ? (
              <OrderBill order={ordered} you={you} isNewStatus={isNewStatus} />
            ) : (
              <CartBill me={me} table={table} pending={pending} busy={busy} onSend={onSend} onQuantity={onQuantity} />
            )}
            {order && !ordered && <OrderSlip order={order} />}
          </div>
        </div>
      </FarSide>
    </div>
  );
}
