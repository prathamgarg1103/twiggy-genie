import { PGlite } from "@electric-sql/pglite";
import { pgliteDb, type Db } from "../src/db/client";
import { seed } from "../src/db/seed";
import type { City } from "../src/domain/geo";
import type { Diet } from "../src/domain/rules";
import { createEvalUser, type User } from "../src/services/users";

export async function freshDb(): Promise<Db> {
  const db = pgliteDb(new PGlite());
  await seed(db);
  return db;
}

export function makeUser(
  db: Db,
  overrides: Partial<{ diet: Diet; allergens: string[]; city: City; budget: number | null }> = {},
): Promise<User> {
  return createEvalUser(db, { diet: "nonveg", allergens: [], city: "Bengaluru", budget: null, ...overrides });
}

/** First dish matching a SQL condition, so tests do not depend on guessed ids. */
export async function findDish(db: Db, where: string): Promise<{ id: string; restaurant_id: string; price: number }> {
  const [dish] = await db.query<{ id: string; restaurant_id: string; price: number }>(
    `SELECT d.id, d.restaurant_id, d.price FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE ${where} ORDER BY d.id LIMIT 1`,
  );
  if (!dish) throw new Error(`No dish matches: ${where}`);
  return dish;
}
