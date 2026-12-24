import { readFile } from "node:fs/promises";
import path from "node:path";
import { CITIES, travelMinutes, type Point } from "../domain/geo";
import { signUp } from "../services/users";
import type { Db } from "./client";

const DATA_DIR = path.join(process.cwd(), "data/raw/twiggy_genie_v1");

interface RawDish {
  name: string;
  allergens: string[];
}

/**
 * The dataset has no "fish" allergen: Fish Fry is listed with no allergens.
 * Serving that to someone allergic to fish is unsafe, so we add the tag here.
 */
export function tagFish<T extends RawDish>(dish: T): T {
  const isFish = /\bfish\b/i.test(dish.name);
  if (!isFish || dish.allergens.includes("fish")) return dish;
  return { ...dish, allergens: [...dish.allergens, "fish"] };
}

/** Creates the tables and loads the dataset. Safe to run again: rows are updated by id. */
export async function seed(db: Db): Promise<{ restaurants: number; dishes: number }> {
  const read = (file: string) => readFile(path.join(DATA_DIR, file), "utf8");
  const [schema, restaurantsJson, dishesJson] = await Promise.all([
    readFile(path.join(process.cwd(), "src/db/schema.sql"), "utf8"),
    read("restaurants.json"),
    read("dishes.json"),
  ]);
  const dishes = (JSON.parse(dishesJson) as RawDish[]).map(tagFish);

  await db.script(schema);
  await db.query(
    `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
     SELECT id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band
     FROM jsonb_to_recordset($1::jsonb) AS r (
       id text, name text, city text, cuisine text, description text, lat double precision, lng double precision,
       rating real, open_hours text, is_open boolean, price_band integer)
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name, city = EXCLUDED.city, cuisine = EXCLUDED.cuisine, description = EXCLUDED.description,
       lat = EXCLUDED.lat, lng = EXCLUDED.lng, rating = EXCLUDED.rating, open_hours = EXCLUDED.open_hours,
       is_open = EXCLUDED.is_open, price_band = EXCLUDED.price_band`,
    [restaurantsJson],
  );
  await db.query(
    `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
     SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating
     FROM jsonb_to_recordset($1::jsonb) AS d (
       id text, restaurant_id text, name text, veg_type text, jain_friendly boolean, spice_level integer,
       allergens text[], price integer, prep_minutes integer, rating real)
     ON CONFLICT (id) DO UPDATE SET
       restaurant_id = EXCLUDED.restaurant_id, name = EXCLUDED.name, veg_type = EXCLUDED.veg_type,
       jain_friendly = EXCLUDED.jain_friendly, spice_level = EXCLUDED.spice_level, allergens = EXCLUDED.allergens,
       price = EXCLUDED.price, prep_minutes = EXCLUDED.prep_minutes, rating = EXCLUDED.rating`,
    [JSON.stringify(dishes)],
  );
  const [counts] = await db.query<{ restaurants: number; dishes: number }>(
    `SELECT (SELECT count(*)::int FROM restaurants) AS restaurants, (SELECT count(*)::int FROM dishes) AS dishes`,
  );
  return counts!;
}

/** In the README as test logins, so this password is public on purpose. */
const DEMO_PASSWORD = "rules-on-the-wall";
const DEMO_EMAILS = ["asha@example.com", "aarav@example.com"];

/** Asha's past orders. The first one repeats, so "my usual" has an answer. */
const USUAL = ["D1216", "D1222"]; // Kadai Paneer (Combo) and Jeera Rice (Large) from Chaat House 49
const DEMO_ORDERS = [
  { daysAgo: 24, dishes: USUAL },
  { daysAgo: 17, dishes: ["D0018", "D0007"] }, // Masala Dosa (Combo) and Medu Vada from Chaat Hub 1
  { daysAgo: 12, dishes: USUAL },
  { daysAgo: 6, dishes: ["D0905", "D0925"] }, // Pani Puri and Pav Bhaji (Combo) from Urban Co 37
  { daysAgo: 3, dishes: USUAL },
];

/** Creates the two test logins, or puts them back to this state. Needs seed() first. */
export async function seedDemo(db: Db): Promise<void> {
  await db.tx(async (tx) => {
    // Orders first: they point at confirmations, which deleting the user removes as well.
    await tx.query(`DELETE FROM orders WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1))`, [DEMO_EMAILS]);
    await tx.query(`DELETE FROM users WHERE email = ANY($1)`, [DEMO_EMAILS]);
    await tx.query(`DELETE FROM login_failures WHERE email = ANY($1)`, [DEMO_EMAILS]);
    const asha = await signUp(tx, "asha@example.com", DEMO_PASSWORD, {
      name: "Asha", diet: "veg", allergens: ["peanut", "tree_nut"], city: "Bengaluru",
      address: "12 Church Street, Bengaluru", budget: 700,
    });
    await signUp(tx, "aarav@example.com", DEMO_PASSWORD, {
      name: "Aarav", diet: "nonveg", allergens: [], city: "Mumbai",
      address: "8 Hill Road, Bandra, Mumbai", budget: 500,
    });
    for (const [index, { daysAgo, dishes }] of DEMO_ORDERS.entries()) {
      const id = `demo_${index + 1}`;
      await tx.query(
        `INSERT INTO confirmations (id, user_id, fingerprint, acknowledged, expires_at, used_at)
         VALUES ($1, $2, 'demo', false, now() - make_interval(days => $3), now() - make_interval(days => $3))`,
        [`conf_${id}`, asha.id, daysAgo],
      );
      const [restaurant] = await tx.query<Point>(
        `SELECT r.lat, r.lng FROM restaurants r JOIN dishes d ON d.restaurant_id = r.id WHERE d.id = $1`,
        [dishes[0]],
      );
      await tx.query(
        `INSERT INTO orders
           (id, user_id, restaurant_id, confirmation_id, total, address, prep_minutes, travel_minutes, placed_at)
         SELECT $1, $2, min(restaurant_id), $3, sum(price), $4, max(prep_minutes), $5, now() - make_interval(days => $6)
         FROM dishes WHERE id = ANY($7)`,
        [
          `ord_${id}`, asha.id, `conf_${id}`, asha.address, travelMinutes(restaurant!, CITIES.Bengaluru), daysAgo,
          dishes,
        ],
      );
      await tx.query(
        `INSERT INTO order_items (order_id, eater_id, eater_name, dish_id, shared, name, price, quantity)
         SELECT $1, $2, $3, id, false, name, price, 1 FROM dishes WHERE id = ANY($4)`,
        [`ord_${id}`, asha.id, asha.name, dishes],
      );
    }
  });
}
