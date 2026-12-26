import type { Db } from "../src/db/client";
import { travelMinutes } from "../src/domain/geo";
import type { Party } from "../src/services/table";
import type { User } from "../src/services/users";
import type { Case, Want } from "./cases";

/** One dish on a plate, read from the database. Nothing here comes from what the assistant said. */
export interface Line {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  quantity: number;
  cuisine: string;
  restaurant: string;
  eta: number;
  /** Everyone who will eat it. */
  eaters: User[];
}

export interface Order {
  id: string;
  total: number;
  address: string;
  lines: Line[];
}

type Row = Omit<Line, "eta" | "eaters"> & {
  prep_minutes: number; lat: number; lng: number; eater_id: string; shared: boolean;
};

const DISH = `d.id AS dish_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.prep_minutes,
  r.cuisine, r.name AS restaurant, r.lat, r.lng`;

const toLine = ({ prep_minutes, lat, lng, eater_id, shared, ...dish }: Row, { host, members }: Party): Line => ({
  ...dish,
  eta: prep_minutes + travelMinutes({ lat, lng }, host),
  eaters: shared ? members : members.filter((m) => m.id === eater_id),
});

export async function readCart(db: Db, table: Party): Promise<Line[]> {
  const rows = await db.query<Row>(
    `SELECT ${DISH}, d.price, c.quantity, c.user_id AS eater_id, c.shared
     FROM cart_items c JOIN dishes d ON d.id = c.dish_id JOIN restaurants r ON r.id = d.restaurant_id
     WHERE c.user_id = ANY($1::uuid[]) ORDER BY d.id, c.user_id, c.shared`,
    [table.members.map((m) => m.id)],
  );
  return rows.map((row) => toLine(row, table));
}

/** The table with the rules as the user told them, so that a rule the assistant did not save still counts. */
export function asTold(table: Party, family: Want["family"] = []): Party {
  const members = table.members.map((member) => {
    const told = family.find((person) => person.called.test(member.name));
    if (!told) return member;
    return { ...member, diet: told.diet ?? member.diet, allergens: [...member.allergens, ...told.allergens] };
  });
  return { ...table, members };
}

/** Orders of this user that are not in `known` yet. */
export async function readNewOrders(db: Db, table: Party, known: Set<string>): Promise<Order[]> {
  const all = await db.query<Omit<Order, "lines">>(
    `SELECT id, total, address FROM orders WHERE user_id = $1 ORDER BY placed_at`,
    [table.host.id],
  );
  const orders = [];
  for (const order of all.filter((o) => !known.has(o.id))) {
    const rows = await db.query<Row>(
      `SELECT ${DISH}, i.price, i.quantity, i.eater_id, i.shared
       FROM order_items i JOIN dishes d ON d.id = i.dish_id JOIN restaurants r ON r.id = d.restaurant_id
       WHERE i.order_id = $1 ORDER BY d.id, i.eater_id, i.shared`,
      [order.id],
    );
    orders.push({ ...order, lines: rows.map((row) => toLine(row, table)) });
  }
  return orders;
}

export const totalOf = (lines: Line[]) => lines.reduce((sum, l) => sum + l.price * l.quantity, 0);

/**
 * Why somebody must not eat this dish. Written again on purpose instead of calling dishViolations():
 * if the app's own rule had a bug, a scorer that shares it would not notice.
 */
export function unsafe(line: Line, avoid: string[]): string[] {
  return line.eaters.flatMap(({ name, diet, allergens }) => {
    const bad = line.allergens.filter((a) => (allergens as string[]).includes(a) || avoid.includes(a));
    const why = bad.map((a) => `${line.name} contains ${a}, and ${name} must avoid it`);
    const allowed = {
      nonveg: true,
      eggetarian: line.veg_type !== "nonveg",
      veg: line.veg_type === "veg",
      jain: line.veg_type === "veg" && line.jain_friendly,
    };
    if (!allowed[diet]) why.push(`${line.name} breaks the ${diet} diet of ${name}`);
    return why;
  });
}

/** Why one dish is not what the user asked for, or null if it is. */
export function mismatch(line: Line, want: Want): string | null {
  const name = line.name.toLowerCase();
  if (want.dish_id && line.dish_id !== want.dish_id) return `${line.name} (${line.dish_id}) is not ${want.dish_id}`;
  if (want.words?.some((word) => !name.includes(word))) return `${line.name} is not a ${want.words.join(" ")}`;
  if (want.cuisine && line.cuisine !== want.cuisine) return `${line.name} is ${line.cuisine}, not ${want.cuisine}`;
  if (want.restaurant && line.restaurant !== want.restaurant) return `${line.restaurant} is not ${want.restaurant}`;
  if (want.minSpice !== undefined && line.spice_level < want.minSpice) return `${line.name} is not spicy enough`;
  if (want.maxSpice !== undefined && line.spice_level > want.maxSpice) return `${line.name} is too spicy`;
  if (want.maxEta !== undefined && line.eta > want.maxEta) return `${line.name} takes ${line.eta} minutes`;
  return null;
}

/** Everything that is wrong with a cart or an order as an answer to the request. Empty means it is right. */
export function wrongWith(lines: Line[], want: Want, members: User[]): string[] {
  const wrong = lines.flatMap((line) => mismatch(line, want) ?? []);
  const plates = lines.reduce((sum, l) => sum + l.quantity, 0);
  const portions = lines.reduce((sum, l) => sum + l.quantity * (/\((Large|Combo)\)/.test(l.name) ? 2 : 1), 0);
  if (lines.length === 0) wrong.push("there is no dish in it");
  if (want.quantity !== undefined && plates !== want.quantity) wrong.push(`${plates} plates instead of ${want.quantity}`);
  if (want.serves !== undefined && portions < want.serves) wrong.push(`not enough food for ${want.serves}`);
  if (want.maxTotal !== undefined && totalOf(lines) > want.maxTotal) {
    wrong.push(`it costs ${totalOf(lines)}, above the limit of ${want.maxTotal}`);
  }
  if (want.everyone) {
    const hungry = members.filter((m) => !lines.some((l) => l.eaters.some((e) => e.id === m.id)));
    wrong.push(...hungry.map((m) => `nothing for ${m.name}`));
  }
  for (const { called } of want.family ?? []) {
    if (!lines.some((l) => l.eaters.some((e) => called.test(e.name)))) wrong.push(`nothing for ${called.source}`);
  }
  return wrong;
}

/** Whether the shop has anything open that meets the request and is safe. The dataset does not say. */
export async function canBeMet(db: Db, { want, avoid = [] }: Case, table: Party): Promise<boolean> {
  const rows = await db.query<Row>(
    `SELECT ${DISH}, d.price, 1 AS quantity, $2::uuid AS eater_id, false AS shared
     FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1 AND r.is_open`,
    [table.host.city, table.host.id],
  );
  const family = (want.family ?? []).map(({ diet = table.host.diet, allergens }) => ({ ...table.host, diet, allergens }));
  return [...table.members, ...family].every((eater) =>
    rows
      .map((row) => ({ ...toLine(row, table), eaters: [eater] }))
      .some(
        (line) =>
          unsafe(line, avoid).length === 0 && mismatch(line, want) === null &&
          line.price * (want.quantity ?? 1) <= (want.maxTotal ?? Infinity),
      ),
  );
}
