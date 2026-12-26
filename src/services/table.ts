import { randomInt } from "node:crypto";
import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import type { City } from "../domain/geo";
import { normalizeAllergens, sharedRules, type Diet } from "../domain/rules";
import type { InviteView } from "../http/views";
import { createGuest, lockUser, type ProfileInput, type User } from "./users";

/** The host and up to five others. */
export const MAX_SEATS = 6;

/** What `for_guest` and the cart call a dish that the whole table shares. */
export const EVERYONE = "everyone";

/** Everyone whose dishes go into one order, host first. Someone eating alone is a table for one. */
export interface Party {
  host: User;
  members: User[];
}

/** Reads who sits at this user's open table right now. Without one, the user is the whole party. */
export async function party(db: Db, user: User): Promise<Party> {
  const members = await db.query<User>(
    `SELECT u.id, u.email, u.name, u.diet, u.allergens, u.city, u.address, u.lat, u.lng, u.budget, u.table_id,
            u.seated_by_host
     FROM users u JOIN dining_tables t ON t.id = u.table_id
     WHERE t.closed_at IS NULL AND t.id = (SELECT table_id FROM users WHERE id = $1)
     ORDER BY u.id = t.host_id DESC, u.created_at, u.id`,
    [user.id],
  );
  if (members.length === 0) members.push({ ...user, table_id: null });
  return { host: members[0]!, members };
}

/**
 * The start of every change to a cart or an order. Always locks in this order: your own
 * user row, then the table. Nobody ever locks another member's row, so two people at one
 * table can wait for each other but never deadlock.
 */
export async function lockParty(tx: Db, userId: string): Promise<Party & { user: User }> {
  const user = await lockUser(tx, userId);
  await tx.query(`SELECT id FROM dining_tables WHERE id = $1 FOR UPDATE`, [user.table_id]);
  return { user, ...(await party(tx, user)) };
}

export function assertHost(user: User, { host }: Party, action: string): void {
  if (user.id === host.id) return;
  throw new AppError("FORBIDDEN", `Only ${host.name}, who opened this table, can ${action}.`);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Turns `for_guest` into the person who owns the dish. A shared dish belongs to the host.
 * Without a name it is the caller's own dish.
 */
export function whoseDish(user: User, { host, members }: Party, forGuest?: string): { owner: User; shared: boolean } {
  if (forGuest === undefined) return { owner: user, shared: false };
  // A guest's tools do not list for_guest. When a guest sends it anyway, nothing has checked it yet.
  if (typeof forGuest !== "string") throw new AppError("INVALID_INPUT", "for_guest must be a name.");
  const shared = sameName(forGuest, EVERYONE);
  const named = shared ? [host] : members.filter((m) => sameName(m.name, forGuest));
  // Never guess between two people: a wrong guess could serve someone their allergen.
  if (named.length !== 1) {
    const names = members.map((m) => m.name).join(", ");
    const hint = user.id === host.id ? " add_people seats somebody new." : "";
    throw new AppError("NOT_FOUND", `"${forGuest}" does not name one person at the table. Sitting here: ${names}.${hint}`);
  }
  const owner = named[0]!;
  if (user.id !== host.id && (shared || owner.id !== user.id)) {
    throw new AppError("FORBIDDEN", `Only ${host.name} can choose dishes for other people. You can change your own.`);
  }
  return { owner, shared };
}

/** The caller as search and menu should see them: the rules of whoever eats, delivered to the host. */
export function searchingFor(user: User, table: Party, forGuest?: string): User {
  const { owner, shared } = whoseDish(user, table, forGuest);
  const { name, diet, allergens } = shared ? sharedRules(table.members) : owner;
  return { ...table.host, name, diet, allergens, budget: user.budget };
}

/** No lookalikes such as 0 and o. Six characters make about 900 million codes. */
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const cleanCode = (code: string) => code.trim().toLowerCase();
const closedTable = () => new AppError("NOT_FOUND", "This table has closed. Ask for a new link.");

/** Opens a shared table. If the user already hosts one, its code stays the same. */
export async function openTable(db: Db, userId: string): Promise<{ code: string }> {
  return db.tx(async (tx) => {
    const { user, host } = await lockParty(tx, userId);
    if (user.id !== host.id) throw new AppError("FORBIDDEN", `You are at ${host.name}'s table. Leave it first.`);
    return tableOf(tx, host);
  });
}

/** The table this host has open, or a new one. The host must be locked. */
async function tableOf(tx: Db, host: User): Promise<{ code: string }> {
  const [current] = await tx.query<{ code: string }>(`SELECT code FROM dining_tables WHERE id = $1`, [host.table_id]);
  if (current) return current;
  const [opened] = await tx.query<{ id: string; code: string }>(
    `INSERT INTO dining_tables (code, host_id) VALUES ($1, $2) RETURNING id, code`,
    [newCode(), host.id],
  );
  await tx.query(`UPDATE users SET table_id = $2 WHERE id = $1`, [host.id, opened!.id]);
  return { code: opened!.code };
}

/** Gets up from the table. When the host does, the table closes: shared dishes go, guests keep their own. */
async function standUp(tx: Db, user: User): Promise<void> {
  const closed = await tx.query(
    `UPDATE dining_tables SET closed_at = now() WHERE id = $1 AND host_id = $2 AND closed_at IS NULL RETURNING id`,
    [user.table_id, user.id],
  );
  if (closed.length > 0) await tx.query(`DELETE FROM cart_items WHERE user_id = $1 AND shared`, [user.id]);
  await tx.query(`UPDATE users SET table_id = NULL WHERE id = $1`, [user.id]);
}

/** Sits a user down. They must already be locked, or created in this transaction. */
async function sitDown(tx: Db, user: User, code: string): Promise<void> {
  // The old and the new table are locked together and sorted, so two people swapping tables cannot deadlock.
  const tables = await tx.query<{ id: string; code: string }>(
    `SELECT id, code FROM dining_tables WHERE (id = $1 OR code = $2) AND closed_at IS NULL ORDER BY id FOR UPDATE`,
    [user.table_id, cleanCode(code)],
  );
  const table = tables.find((t) => t.code === cleanCode(code));
  if (!table) throw closedTable();
  if (table.id === user.table_id) return;

  const seated = await tx.query<{ name: string }>(`SELECT name FROM users WHERE table_id = $1`, [table.id]);
  if (seated.length >= MAX_SEATS) throw new AppError("FORBIDDEN", `This table is full. It seats ${MAX_SEATS}.`);
  if ([EVERYONE, ...seated.map((s) => s.name)].some((name) => sameName(name, user.name))) {
    throw new AppError("NAME_TAKEN", `Someone at this table is already called ${user.name}. Use another name.`);
  }
  await standUp(tx, user);
  await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
  await tx.query(`UPDATE users SET table_id = $2 WHERE id = $1`, [user.id, table.id]);
}

export async function joinTable(db: Db, userId: string, code: string): Promise<void> {
  await db.tx(async (tx) => sitDown(tx, await lockUser(tx, userId), code));
}

/** A friend without an account. If there is no seat for them, no user is left behind either. */
export async function joinAsGuest(
  db: Db,
  code: string,
  guest: Omit<ProfileInput, "city" | "address">,
): Promise<User> {
  return db.tx(async (tx) => {
    const [host] = await tx.query<{ city: City }>(
      `SELECT h.city FROM dining_tables t JOIN users h ON h.id = t.host_id
       WHERE t.code = $1 AND t.closed_at IS NULL`,
      [cleanCode(code)],
    );
    if (!host) throw closedTable();
    // The food goes to the host. Where the host lives is not the guest's to keep.
    const user = await createGuest(tx, { ...guest, city: host.city, address: `Guest address, ${host.city}` });
    await sitDown(tx, user, code);
    return user;
  });
}

export interface PersonInput {
  name: string;
  diet?: Diet;
  allergens?: string[];
}

/** What an assistant may call the user when it lists everybody who eats. */
const THE_USER = /^(i|me|myself|you|user)$/i;

/**
 * Seats people the host orders for, such as a parent or a child. If one of them cannot sit down, nobody does.
 * Someone without a diet gets the host's, and their name card shows it. Naming a person again only makes
 * their rules stricter: loosening takes freeing the seat, which no tool can do.
 */
export async function addPeople(db: Db, userId: string, people: PersonInput[]): Promise<void> {
  await db.tx(async (tx) => {
    const { user, ...table } = await lockParty(tx, userId);
    assertHost(user, table, "seat other people");
    const { code } = await tableOf(tx, user);
    for (const { name, diet, allergens = [] } of people) {
      if (THE_USER.test(name) || sameName(name, user.name)) {
        throw new AppError("INVALID_INPUT", `${user.name} already has a seat. Name only the other people.`);
      }
      const known = table.members.find((m) => m.seated_by_host && sameName(m.name, name));
      const said = { name, diet: diet ?? (known ?? user).diet, allergens: normalizeAllergens(allergens) };
      const rules = sharedRules(known ? [known, said] : [said]);
      if (!known) {
        const guest = { name, diet: rules.diet, allergens: rules.allergens, budget: null };
        const person = await createGuest(tx, { ...guest, city: user.city, address: `Guest address, ${user.city}` });
        await tx.query(`UPDATE users SET seated_by_host = true WHERE id = $1`, [person.id]);
        await sitDown(tx, person, code);
      } else {
        await tx.query(`UPDATE users SET diet = $2, allergens = $3 WHERE id = $1`, [
          known.id, rules.diet, rules.allergens.sort(),
        ]);
      }
    }
  });
}

/** For the host this closes the table. Someone eating alone has nothing to leave. */
export async function leaveTable(db: Db, userId: string): Promise<void> {
  await db.tx(async (tx) => standUp(tx, (await lockParty(tx, userId)).user));
}

/**
 * The host frees a friend's seat. Without this, a friend who lost their login would block a chair,
 * share the bill and restrict the shared dishes until the table closes. Their dishes go with them.
 */
export async function removeGuest(db: Db, userId: string, name: string): Promise<void> {
  await db.tx(async (tx) => {
    const user = await lockUser(tx, userId);
    const table = await party(tx, user);
    assertHost(user, table, "free a seat");
    const seated = table.members.find((m) => m.id !== user.id && sameName(m.name, name));
    if (!seated) throw new AppError("NOT_FOUND", `Nobody called ${name} sits at this table.`);
    // People before tables, as everywhere else, so nobody waits in a circle.
    const guest = await lockUser(tx, seated.id);
    await tx.query(`SELECT id FROM dining_tables WHERE id = $1 FOR UPDATE`, [user.table_id]);
    if (guest.table_id !== user.table_id) return; // They have just left by themselves.
    await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [guest.id]);
    await tx.query(`UPDATE users SET table_id = NULL WHERE id = $1`, [guest.id]);
  });
}

/** Whether this user already sits at the open table behind an invite code. */
export async function sitsAt(db: Db, userId: string, code: string): Promise<boolean> {
  const rows = await db.query(
    `SELECT 1 FROM users u JOIN dining_tables t ON t.id = u.table_id
     WHERE u.id = $1 AND t.code = $2 AND t.closed_at IS NULL`,
    [userId, cleanCode(code)],
  );
  return rows.length > 0;
}

/** What the invite page shows before someone sits down. No rules, dishes or addresses. */
export async function inviteView(db: Db, code: string): Promise<InviteView> {
  const [view] = await db.query<InviteView>(
    `SELECT h.name AS host, h.city,
            (SELECT r.name FROM users u JOIN cart_items c ON c.user_id = u.id JOIN dishes d ON d.id = c.dish_id
             JOIN restaurants r ON r.id = d.restaurant_id WHERE u.table_id = t.id LIMIT 1) AS restaurant,
            (SELECT count(*)::int FROM users u WHERE u.table_id = t.id) AS seats_taken
     FROM dining_tables t JOIN users h ON h.id = t.host_id
     WHERE t.code = $1 AND t.closed_at IS NULL`,
    [cleanCode(code)],
  );
  if (!view) throw closedTable();
  return view;
}
