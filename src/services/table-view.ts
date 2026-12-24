import type { Db } from "../db/client";
import type { TableView } from "../http/views";
import { cartOf } from "./cart";
import { newestOrder } from "./orders";
import { party } from "./table";
import type { User } from "./users";

/** Everything the right half of the screen shows: who sits where, the bill and the newest order. */
export async function tableView(db: Db, user: User): Promise<TableView> {
  const table = await party(db, user);
  const { host, members } = table;
  const [open] = await db.query<{ code: string }>(`SELECT code FROM dining_tables WHERE id = $1`, [host.table_id]);
  const { cart, amounts } = await cartOf(db, user, table);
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
    order: await newestOrder(db, user.id, host.table_id),
  };
}
