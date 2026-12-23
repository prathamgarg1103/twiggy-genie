import { readFile } from "node:fs/promises";
import path from "node:path";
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
