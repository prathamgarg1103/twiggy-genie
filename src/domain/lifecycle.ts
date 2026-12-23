/**
 * The order-status simulator. Status is calculated from how long ago the order
 * was placed, so there is no background job that can crash or be put to sleep.
 */
export const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type Stage = (typeof STAGES)[number];
export type OrderStatus = Stage | "CANCELLED";

export interface OrderClock {
  placed_at: Date;
  cancelled_at: Date | null;
  prep_minutes: number;
  travel_minutes: number;
}

const ACCEPT_AFTER = 1;
const PREPARE_AFTER = 2;

/** Simulated minutes per real minute. 10 means a 30-minute delivery takes 3. */
export function simulationSpeed(): number {
  const raw = process.env.SIMULATION_SPEED ?? "10";
  const speed = Number(raw);
  if (!Number.isFinite(speed) || speed <= 0) throw new Error(`SIMULATION_SPEED must be a positive number, got "${raw}"`);
  return speed;
}

/** Delivery lands exactly prep + travel after the order, the same estimate the user was shown. */
export function timeline(order: OrderClock, speed: number): { status: Stage; at: Date }[] {
  const ready = Math.max(PREPARE_AFTER, order.prep_minutes);
  const offsets = [0, ACCEPT_AFTER, PREPARE_AFTER, ready, ready + order.travel_minutes];
  return STAGES.map((status, i) => ({
    status,
    at: new Date(order.placed_at.getTime() + (offsets[i]! * 60_000) / speed),
  }));
}

export function statusAt(order: OrderClock, now: Date, speed: number): OrderStatus {
  if (order.cancelled_at) return "CANCELLED";
  const reached = timeline(order, speed).filter((step) => step.at <= now);
  return reached.at(-1)?.status ?? "PLACED";
}

export function canCancel(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED" || status === "PREPARING";
}
