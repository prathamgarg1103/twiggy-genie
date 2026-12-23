import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import { travelMinutes } from "../domain/geo";
import { dishViolations, normalizeAllergens, type Allergen, type VegType } from "../domain/rules";
import type { User } from "./users";

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  exclude_allergens?: string[];
  include_closed?: boolean;
  sort_by?: "rating" | "price" | "eta";
  limit?: number;
}

interface CatalogRow {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  dish_rating: number;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  is_open: boolean;
}

function toDish(row: CatalogRow, travel: number) {
  return {
    dish_id: row.dish_id,
    name: row.name,
    price: row.price,
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly,
    spice_level: row.spice_level,
    allergens: row.allergens,
    rating: row.dish_rating,
    eta_minutes: row.prep_minutes + travel,
  };
}

export type DishView = ReturnType<typeof toDish>;

export interface RestaurantHit {
  restaurant_id: string;
  name: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  matching_dishes: DishView[];
}

const DISHES_PER_RESTAURANT = 5;

/** "Paneer Biryanis" -> ["paneer", "biryani"], so plurals still match. */
const words = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));

/**
 * Finds dishes this user can safely order in their city, grouped by restaurant.
 * `filtered_out` counts what each rule removed, so the agent can explain an
 * empty result ("every Chinese dish here contains soy") instead of guessing.
 */
export async function searchRestaurants(db: Db, user: User, filters: SearchFilters) {
  const rows = await db.query<CatalogRow>(
    `SELECT d.id AS dish_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price,
            d.prep_minutes, d.rating AS dish_rating,
            r.id AS restaurant_id, r.name AS restaurant_name, r.cuisine, r.lat, r.lng, r.rating, r.is_open
     FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1`,
    [user.city],
  );
  const eater = {
    diet: user.diet,
    allergens: [...user.allergens, ...normalizeAllergens(filters.exclude_allergens ?? [])],
  };
  const queryWords = words(filters.query ?? "");
  const cuisineWords = words(filters.cuisine ?? "");
  const filtered_out = { diet: 0, allergens: 0, closed: 0, price: 0, eta: 0, other_filters: 0 };
  const hits = new Map<string, RestaurantHit>();
  const travelTimes = new Map<string, number>();
  let text_matches = 0;

  for (const row of rows) {
    const haystack = words(`${row.name} ${row.restaurant_name} ${row.cuisine}`).join(" ");
    const cuisine = words(row.cuisine).join(" ");
    if (!queryWords.every((w) => haystack.includes(w)) || !cuisineWords.every((w) => cuisine.includes(w))) continue;
    text_matches++;

    const travel = travelTimes.get(row.restaurant_id) ?? travelMinutes(row, user);
    travelTimes.set(row.restaurant_id, travel);
    const violations = dishViolations(row, eater);
    if (violations.some((v) => v.code === "ALLERGEN_CONFLICT")) filtered_out.allergens++;
    else if (violations.length > 0) filtered_out.diet++;
    else if (!row.is_open && !filters.include_closed) filtered_out.closed++;
    else if (filters.max_price !== undefined && row.price > filters.max_price) filtered_out.price++;
    else if (filters.max_eta_minutes !== undefined && row.prep_minutes + travel > filters.max_eta_minutes)
      filtered_out.eta++;
    else if (
      (filters.veg_only && row.veg_type !== "veg") ||
      (filters.min_rating !== undefined && row.rating < filters.min_rating) ||
      (filters.min_spice !== undefined && row.spice_level < filters.min_spice) ||
      (filters.max_spice !== undefined && row.spice_level > filters.max_spice)
    )
      filtered_out.other_filters++;
    else {
      const hit = hits.get(row.restaurant_id) ?? {
        restaurant_id: row.restaurant_id,
        name: row.restaurant_name,
        cuisine: row.cuisine,
        rating: row.rating,
        is_open: row.is_open,
        matching_dishes: [],
      };
      hit.matching_dishes.push(toDish(row, travel));
      hits.set(row.restaurant_id, hit);
    }
  }

  const sortBy = filters.sort_by ?? "rating";
  const dishKey = (d: DishView) => (sortBy === "price" ? d.price : sortBy === "eta" ? d.eta_minutes : -d.rating);
  const restaurantKey = (r: RestaurantHit) => (sortBy === "rating" ? -r.rating : dishKey(r.matching_dishes[0]!));
  const all = [...hits.values()];
  for (const hit of all) hit.matching_dishes.sort((a, b) => dishKey(a) - dishKey(b));
  all.sort((a, b) => restaurantKey(a) - restaurantKey(b));

  return {
    city: user.city,
    restaurants: all.slice(0, filters.limit ?? 5).map((r) => ({
      ...r,
      matching_dishes: r.matching_dishes.slice(0, DISHES_PER_RESTAURANT),
    })),
    total_restaurants: all.length,
    text_matches,
    filtered_out,
  };
}

/** The full menu. Dishes the user must not have are shown but marked, with the reason. */
export async function getMenu(db: Db, user: User, restaurantId: string) {
  const [restaurant] = await db.query<{
    id: string; name: string; city: string; cuisine: string; rating: number;
    open_hours: string; is_open: boolean; lat: number; lng: number;
  }>(`SELECT id, name, city, cuisine, rating, open_hours, is_open, lat, lng FROM restaurants WHERE id = $1`, [
    restaurantId,
  ]);
  if (!restaurant) throw new AppError("NOT_FOUND", `No restaurant with id ${restaurantId}.`);
  const rows = await db.query<CatalogRow>(
    `SELECT id AS dish_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes,
            rating AS dish_rating
     FROM dishes WHERE restaurant_id = $1 ORDER BY id`,
    [restaurantId],
  );
  const travel = travelMinutes(restaurant, user);
  return {
    restaurant_id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    open_hours: restaurant.open_hours,
    is_open: restaurant.is_open,
    delivers_to_user: restaurant.city === user.city,
    dishes: rows.map((row) => {
      const blocked_reasons = dishViolations(row, user).map((v) => v.message);
      return { ...toDish(row, travel), allowed_for_user: blocked_reasons.length === 0, blocked_reasons };
    }),
  };
}
