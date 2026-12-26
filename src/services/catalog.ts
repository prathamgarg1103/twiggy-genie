import type { Db } from "../db/client";
import { AppError } from "../domain/errors";
import { travelMinutes } from "../domain/geo";
import { dishViolations, normalizeAllergens, sharedRules, type Allergen, type Eater, type VegType } from "../domain/rules";
import type { MenuResult, SearchFilters, SearchResult, TableSearchFilters, TableSearchResult } from "../mcp/schemas";
import type { User } from "./users";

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

/** Words in a request that say nothing about which dish: "chinese food" means "chinese". */
const EMPTY_WORDS = /^(food|dish|dishes|meal|meals)$/;

/** "Paneer Curries" -> ["paneer", "curry"], so plurals still match. */
const words = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((w) => !EMPTY_WORDS.test(w))
    .map((w) => (w.length > 3 ? w.replace(/s$/, "").replace(/ie$/, "y") : w));

/** The words the user asked for. Text without any, such as "!!!", must not count as "show everything". */
function searchWords(text: string | undefined): string[] {
  if (text === undefined || text.trim() === "") return [];
  const found = words(text);
  if (found.length === 0) {
    throw new AppError("INVALID_INPUT", `"${text}" has no words to search for. Leave it out to see everything.`);
  }
  return found;
}

/** Whole words, or the start of one from four letters on: "choc" finds chocolate, "7" never finds 97. */
const includesWord = (list: string[], word: string) =>
  list.some((w) => w === word || (word.length >= 4 && w.startsWith(word)));

/**
 * How well a dish fits the words, best first: 0 the restaurant is named in full, 1 the dish or
 * cuisine fits, 2 only the restaurant's name fits, null no match. The two are never mixed,
 * or a chicken roll from "Biryani Express 93" would come back as chicken biryani.
 */
function textRank(row: CatalogRow, queryWords: string[]): 0 | 1 | 2 | null {
  const dishWords = words(`${row.name} ${row.cuisine}`);
  const nameWords = words(row.restaurant_name);
  const fitsDish = (list: string[]) => list.every((w) => includesWord(dishWords, w));

  // "masala dosa Dosa Junction 7": take the name out once, the rest must describe the dish.
  const rest = [...queryWords];
  const namedInFull = nameWords.every((w) => rest.includes(w) && rest.splice(rest.indexOf(w), 1));
  if (namedInFull && fitsDish(rest)) return 0;
  if (fitsDish(queryWords)) return 1;
  // One word is a wish for food, not a name: "biryani" must not find the rolls at Biryani Express 93.
  if (queryWords.length > 1 && queryWords.every((w) => nameWords.includes(w))) return 2;
  return null;
}

const fitsCuisine = (row: CatalogRow, cuisineWords: string[]) =>
  cuisineWords.every((w) => includesWord(words(row.cuisine), w));

function dishesInCity(db: Db, city: string): Promise<CatalogRow[]> {
  return db.query<CatalogRow>(
    `SELECT d.id AS dish_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price,
            d.prep_minutes, d.rating AS dish_rating,
            r.id AS restaurant_id, r.name AS restaurant_name, r.cuisine, r.lat, r.lng, r.rating, r.is_open
     FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1
     ORDER BY d.id`,
    [city],
  );
}

/**
 * Finds dishes this user can safely order in their city, grouped by restaurant.
 * `filtered_out` counts what each rule removed. An empty result also gets a `note`
 * ("every Chinese dish here contains soy"), so the agent can explain it instead of guessing.
 */
export async function searchRestaurants(db: Db, user: User, filters: SearchFilters): Promise<SearchResult> {
  const rows = await dishesInCity(db, user.city);
  const eater = {
    name: user.name,
    diet: user.diet,
    allergens: [...user.allergens, ...normalizeAllergens(filters.exclude_allergens ?? [])],
  };
  const queryWords = searchWords(filters.query);
  const cuisineWords = searchWords(filters.cuisine);
  const filtered_out = { diet: 0, allergens: 0, closed: 0, price: 0, eta: 0, other_filters: 0 };
  const hits = new Map<string, RestaurantHit>();
  const ranks = new Map<string, number>();
  const travelTimes = new Map<string, number>();
  const matches: CatalogRow[] = [];

  for (const row of rows) {
    const rank = textRank(row, queryWords);
    if (rank === null || !fitsCuisine(row, cuisineWords)) continue;
    matches.push(row);
    ranks.set(row.dish_id, rank);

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
  const rankOf = (d: DishView) => ranks.get(d.dish_id)!;
  // The better rated dish wins when two cost the same or take equally long.
  const compareDishes = (a: DishView, b: DishView) =>
    rankOf(a) - rankOf(b) || dishKey(a) - dishKey(b) || b.rating - a.rating;
  const all = [...hits.values()];
  for (const hit of all) hit.matching_dishes.sort(compareDishes);
  // Its best dish comes first now, so that dish stands for the restaurant. By rating, the restaurant's own rating counts.
  const best = (r: RestaurantHit) => r.matching_dishes[0]!;
  all.sort((a, b) =>
    sortBy === "rating"
      ? rankOf(best(a)) - rankOf(best(b)) || b.rating - a.rating
      : compareDishes(best(a), best(b)),
  );

  return {
    city: user.city,
    budget: user.budget,
    restaurants: all.slice(0, filters.limit ?? 5).map((r) => ({
      ...r,
      matching_dishes: r.matching_dishes.slice(0, DISHES_PER_RESTAURANT),
      total_matching_dishes: r.matching_dishes.length,
    })),
    total_restaurants: all.length,
    text_matches: matches.length,
    filtered_out,
    ...(all.length === 0 && {
      note: matches.length === 0 ? noMatch(rows, user, eater, filters) : allRemoved(matches, user, eater, filters),
    }),
  };
}

const list = (names: string[]) => [...new Set(names)].join(", ");
const cuisinesHere = (rows: CatalogRow[]) => `Cuisines here: ${list(rows.map((row) => row.cuisine).sort())}.`;

const isSafe = (row: CatalogRow, eater: Eater) => row.is_open && dishViolations(row, eater).length === 0;

/** Nothing has this name. Says what sounds similar, so nobody has to search the city by trial and error. */
function noMatch(rows: CatalogRow[], user: User, eater: Eater, { query, cuisine }: SearchFilters): string {
  const wished = searchWords(query).filter((word) => word.length >= 4);
  const similar = (name: string) => words(name).some((word) => wished.includes(word));
  const dishes = examples(rows.filter((row) => isSafe(row, eater) && similar(row.name)), wished);
  const restaurants = rows.filter((r) => similar(r.restaurant_name)).map((r) => `${r.restaurant_name} (${r.restaurant_id})`);
  return [
    `Nothing in ${user.city} matches "${[query, cuisine].filter(Boolean).join(", ")}".`,
    dishes.length > 0 && `Safe dishes with a similar name: ${list(dishes.map((d) => `${d.name} (${d.dish_id})`))}.`,
    restaurants.length > 0 && `Other restaurants with a similar name: ${list(restaurants)}. Ask before you add anything from these.`,
    cuisinesHere(rows),
    "The words are only compared with names, so leave out words like light or dinner.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** There are such dishes, but the user's rules or wishes removed them all. Says which rule, and what comes closest. */
function allRemoved(matches: CatalogRow[], user: User, eater: Eater, filters: SearchFilters): string {
  const reasons = oneOfEach(matches).flatMap((row) => dishViolations(row, eater).slice(0, 1).map((v) => v.message));
  const eta = (row: CatalogRow) => row.prep_minutes + travelMinutes(row, user);
  const distance = (row: CatalogRow) => (filters.max_price === undefined ? eta(row) : row.price);
  const [closest] = matches.filter((row) => isSafe(row, eater)).sort((a, b) => distance(a) - distance(b));
  return [
    `${matches.length} dishes match, but none can be offered.`,
    ...reasons.slice(0, EXAMPLES),
    closest
      ? `The closest that is safe and open: ${closest.name} (${closest.dish_id}) at ${closest.restaurant_name}, Rs ${closest.price}, about ${eta(closest)} minutes.`
      : reasons.length === 0 && "Every restaurant that has them is closed.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The full menu. Dishes the user must not have are shown but marked, with the reason. */
export async function getMenu(
  db: Db,
  user: User,
  restaurantId: string,
  excludeAllergens: string[] = [],
): Promise<MenuResult> {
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
  const eater = { ...user, allergens: [...user.allergens, ...normalizeAllergens(excludeAllergens)] };
  return {
    restaurant_id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    open_hours: restaurant.open_hours,
    is_open: restaurant.is_open,
    delivers_to_user: restaurant.city === user.city,
    budget: user.budget,
    dishes: rows.map((row) => {
      const blocked_reasons = dishViolations(row, eater).map((v) => v.message);
      return { ...toDish(row, travel), allowed_for_user: blocked_reasons.length === 0, blocked_reasons };
    }),
  };
}

const EXAMPLES = 3;

/** Keeps the first row of each dish. "Masala Dosa (Large)" adds nothing after "Masala Dosa". */
function oneOfEach(rows: CatalogRow[]): CatalogRow[] {
  const byBaseName = new Map<string, CatalogRow>();
  for (const row of rows) {
    const baseName = row.name.replace(/ \(.*\)$/, "");
    if (!byBaseName.has(baseName)) byBaseName.set(baseName, row);
  }
  return [...byBaseName.values()];
}

/** Text matches first, then the best rated. */
function examples(rows: CatalogRow[], queryWords: string[]) {
  const matches = (row: CatalogRow) => Number(textRank(row, queryWords) === 1);
  const best = [...rows].sort((a, b) => matches(b) - matches(a) || b.dish_rating - a.dish_rating);
  return oneOfEach(best).slice(0, EXAMPLES).map(({ dish_id, name, price }) => ({ dish_id, name, price }));
}

/**
 * Finds restaurants where everyone at a shared table can eat something. Places where
 * everyone has different dishes to choose from come first, the best rated on top. The food
 * goes to the host, so the host's city and address decide what is near.
 *
 * The words choose the restaurant, not each person's dish: when one friend wants
 * biryani, the others still see everything they can eat there.
 */
export async function searchForTable(
  db: Db,
  host: User,
  eaters: User[],
  filters: TableSearchFilters,
): Promise<TableSearchResult> {
  const queryWords = searchWords(filters.query);
  const cuisineWords = searchWords(filters.cuisine);
  const rows = await dishesInCity(db, host.city);
  const menus = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    if (!row.is_open || !fitsCuisine(row, cuisineWords)) continue;
    menus.set(row.restaurant_id, [...(menus.get(row.restaurant_id) ?? []), row]);
  }

  const restaurants: TableSearchResult["restaurants"] = [];
  const hungry: string[] = [];
  let left_out = 0;
  for (const menu of menus.values()) {
    if (!menu.some((row) => textRank(row, queryWords) !== null)) continue;
    const affordable = menu.filter((row) => filters.max_price === undefined || row.price <= filters.max_price);
    const safeFor = (eater: Eater) => affordable.filter((row) => dishViolations(row, eater).length === 0);
    const choices = eaters.map((eater) => ({ name: eater.name, rows: safeFor(eater) }));
    const fewest_options = Math.min(...choices.map((c) => c.rows.length));
    if (fewest_options === 0) {
      hungry.push(...choices.filter((c) => c.rows.length === 0).map((c) => c.name));
      left_out++;
      continue;
    }
    const { restaurant_id, restaurant_name, cuisine, rating } = menu[0]!;
    const prepTimes = choices.flatMap((c) => c.rows.map((row) => row.prep_minutes));
    restaurants.push({
      restaurant_id,
      name: restaurant_name,
      cuisine,
      rating,
      eta_minutes: Math.min(...prepTimes) + travelMinutes(menu[0]!, host),
      fewest_options,
      options: choices.map((c) => ({
        name: c.name,
        dishes: c.rows.length,
        examples: examples(c.rows, queryWords),
      })),
      shareable: examples(safeFor(sharedRules(eaters)), queryWords),
    });
  }
  // One dish in three sizes is no choice, so this counts the examples: up to three, each a different dish.
  const choice = (r: (typeof restaurants)[number]) => Math.min(...r.options.map((o) => o.examples.length));
  restaurants.sort((a, b) => choice(b) - choice(a) || b.rating - a.rating || b.fewest_options - a.fewest_options);
  const note =
    left_out > 0
      ? `${left_out} restaurants match, but at each of them somebody could eat nothing: ${list(hungry)}. Try other words, another cuisine or a higher price.`
      : `No open restaurant in ${host.city} matches. ${cuisinesHere(rows)}`;
  return { restaurants: restaurants.slice(0, filters.limit ?? 5), left_out, ...(restaurants.length === 0 && { note }) };
}
