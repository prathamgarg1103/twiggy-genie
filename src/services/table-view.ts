import type { Db } from "../db/client";
import type { TableView } from "../http/views";
import type { OrderView } from "../mcp/schemas";
import { cartOf } from "./cart";
import { recentOrders } from "./orders";
import { party } from "./table";
import type { User } from "./users";

/** Yesterday's dinner is not on the table any more. */
const ON_THE_TABLE_MS = 3 * 60 * 60_000;

const isMoving = ({ status }: OrderView) => status !== "DELIVERED" && status !== "CANCELLED";

/** Everything the right half of the screen shows: who sits where, the bill and the order. */
export async function tableView(db: Db, user: User): Promise<TableView> {
  const table = await party(db, user);
  const { host, members } = table;
  const [open] = await db.query<{ code: string }>(`SELECT code FROM dining_tables WHERE id = $1`, [host.table_id]);
  const { cart, amounts } = await cartOf(db, user, table);
  const orders = await recentOrders(db, user.id);
  const recent = orders.filter((order) => Date.now() - Date.parse(order.placed_at) < ON_THE_TABLE_MS);
  return {
    invite_code: open?.code ?? null,
    is_host: user.id === host.id,
    seats: members.map((m, i) => ({
      name: m.name,
      diet: m.diet,
      allergens: m.allergens,
      amount: amounts[i]!,
      is_you: m.id === user.id,
      is_host: m.id === host.id,
    })),
    cart,
    order: recent.find(isMoving) ?? recent[0] ?? null,
    orders,
  };
}
