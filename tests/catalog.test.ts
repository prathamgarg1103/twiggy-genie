import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { seedDemo } from "../src/db/seed";
import { dishViolations, type DishFacts } from "../src/domain/rules";
import { searchParams } from "../src/http/schemas";
import type { SearchFilters } from "../src/mcp/schemas";
import { getMenu, searchForTable, searchRestaurants } from "../src/services/catalog";
import { logIn } from "../src/services/users";
import { findDish, freshDb, makeUser } from "./helpers";

let db: Db;
beforeAll(async () => void (db = await freshDb()), 60_000);
afterAll(() => db.close());

describe("search", () => {
  it("applies diet, allergens, price, spice and ETA together (sample intent 1)", async () => {
    const user = await makeUser(db, { diet: "veg", allergens: ["peanut"] });
    const result = await searchRestaurants(db, user, { max_price: 300, max_eta_minutes: 30, min_spice: 3, limit: 20 });
    const dishes = result.restaurants.flatMap((r) => r.matching_dishes);
    expect(dishes.length).toBeGreaterThan(0);
    for (const d of dishes) {
      expect(d.veg_type).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.eta_minutes).toBeLessThanOrEqual(30);
      expect(d.spice_level).toBeGreaterThanOrEqual(3);
    }
    expect(result.restaurants.every((r) => r.is_open)).toBe(true);
  });
  it("explains that every Chinese dish contains soy (sample intent 10)", async () => {
    const user = await makeUser(db, { diet: "veg", allergens: ["soy"], city: "Hyderabad" });
    const result = await searchRestaurants(db, user, { cuisine: "Chinese" });
    expect(result.restaurants).toEqual([]);
    if (result.text_matches > 0) expect(result.filtered_out.allergens).toBeGreaterThan(0);
  });
  it("reports no text match when a city does not serve the dish (sample intent 5)", async () => {
    const result = await searchRestaurants(db, await makeUser(db, { diet: "veg", city: "Pune" }), { query: "paneer biryanis" });
    expect(result).toMatchObject({ restaurants: [], text_matches: 0 });
  });
  it("matches plurals", async () => {
    const user = await makeUser(db, { city: "Mumbai" });
    expect((await searchRestaurants(db, user, { query: "chicken biryanis" })).total_restaurants).toBeGreaterThan(0);
  });
  it("sorts by price", async () => {
    const result = await searchRestaurants(db, await makeUser(db), { sort_by: "price", limit: 20 });
    const cheapest = result.restaurants.map((r) => r.matching_dishes[0]!.price);
    expect(cheapest).toEqual([...cheapest].sort((a, b) => a - b));
  });
  it("puts the better rated dish first when prices are equal", async () => {
    const user = await makeUser(db, { diet: "veg" });
    const { restaurants } = await searchRestaurants(db, user, { query: "rasmalai", sort_by: "price" });
    // One place has three for Rs 124. Three other places start at Rs 148.
    expect(restaurants[0]!.matching_dishes.map((d) => [d.price, d.rating])).toEqual([[124, 4.9], [124, 4.4], [124, 4], [156, 4.1]]);
    const cheapest = restaurants.map((r) => r.matching_dishes[0]!);
    expect(cheapest.filter((d) => d.price === 148).map((d) => d.rating)).toEqual([4.9, 4.6, 4.4]);
  });
  it("hides Fish Fry from someone allergic to fish", async () => {
    const user = await makeUser(db, { allergens: ["fish"], city: "Chennai" });
    const result = await searchRestaurants(db, user, { query: "fish fry" });
    expect(result.restaurants).toEqual([]);
    expect(result.filtered_out.allergens).toBeGreaterThan(0);
  });
  describe("when nothing is found, the note says why", () => {
    const noteFor = async (user: Parameters<typeof makeUser>[1], filters: SearchFilters) => {
      const result = await searchRestaurants(db, await makeUser(db, user), filters);
      expect(result.restaurants).toEqual([]);
      return result.note!;
    };

    it("names restaurants that sound alike (sample intent 6)", async () => {
      const note = await noteFor({ city: "Bengaluru" }, { query: "Spice House 7" });
      expect(note).toContain('Nothing in Bengaluru matches "Spice House 7".');
      expect(note).toContain("Spice Kitchen 79 (R079)");
      expect(note).toContain("Ask before you add anything from these.");
      expect(note).not.toContain("Dosa Junction 7");
    });
    it("lists the cuisines of a city that lacks the one asked for", async () => {
      const note = await noteFor({ city: "Hyderabad" }, { cuisine: "Chinese" });
      expect(note).toMatch(/Cuisines here: Biryani, .*South Indian/);
      expect(note).not.toMatch(/Cuisines here:.*Chinese/);
    });
    it("offers safe dishes with a similar name (sample intent 5)", async () => {
      const note = await noteFor({ city: "Pune", diet: "veg", allergens: ["dairy"] }, { query: "chicken biryani" });
      expect(note).not.toContain("Safe dishes");
      expect(await noteFor({ city: "Pune", diet: "veg" }, { query: "paneer biryani" })).toMatch(/Safe dishes .*Paneer/);
    });
    it("gives the reason when a rule removed the dish (sample intent 12)", async () => {
      const note = await noteFor({ city: "Chennai", allergens: ["egg"] }, { query: "egg fried rice" });
      expect(note).toMatch(/^\d+ dishes match, but none can be offered\. Egg Fried Rice.* contains egg/);
    });
    it("offers the closest safe dish when only the price was too low", async () => {
      const note = await noteFor({ city: "Bengaluru", diet: "veg" }, { query: "masala dosa", max_price: 50 });
      expect(note).toMatch(/The closest that is safe and open: .*Dosa.*, Rs \d+, about \d+ minutes\./);
    });
    it("stays silent when there is a result", async () => {
      expect((await searchRestaurants(db, await makeUser(db), {})).note).toBeUndefined();
    });
  });
  it("shows a full menu with blocked dishes marked", async () => {
    const menu = await getMenu(db, await makeUser(db, { diet: "jain" }), "R001");
    expect(menu.dishes).toHaveLength(25);
    for (const d of menu.dishes) expect(d.allowed_for_user).toBe(d.jain_friendly && d.veg_type === "veg");
  });
});

describe("matching words", () => {
  const search = async (profile: Parameters<typeof makeUser>[1], filters: SearchFilters) =>
    searchRestaurants(db, await makeUser(db, profile), { limit: 20, ...filters });
  const names = (result: Awaited<ReturnType<typeof search>>) =>
    result.restaurants.flatMap((r) => r.matching_dishes.map((d) => d.name));

  it("never takes a word from the restaurant's name to describe a dish (sample intents 15 and 22)", async () => {
    expect((await search({ city: "Delhi" }, { query: "chicken biryani" })).text_matches).toBe(0);
    const hyderabad = names(await search({ city: "Hyderabad" }, { query: "chicken biryani" }));
    expect(hyderabad.length).toBeGreaterThan(0);
    for (const name of hyderabad) expect(name).toMatch(/Chicken Biryani/);
  });
  it("reads a single word as food, not as part of a restaurant's name", async () => {
    expect((await search({ city: "Delhi" }, { query: "biryani" })).text_matches).toBe(0);
    expect((await search({}, { query: "sweet corn" })).text_matches).toBe(0);
  });
  it("puts an exactly named restaurant first and does not confuse 7 with 97", async () => {
    const result = await search({}, { query: "Dosa Junction 7" });
    expect(result.restaurants.map((r) => r.name)).toEqual(["Dosa Junction 7"]);
    expect(result.restaurants[0]!.total_matching_dishes).toBe(25);
    const both = await search({}, { query: "Dosa Junction" });
    expect(both.restaurants.map((r) => r.name).sort()).toEqual(["Dosa Junction 7", "Dosa Junction 97"]);
  });
  it("finds a dish at a named restaurant", async () => {
    const result = await search({}, { query: "masala dosa Chaat Hub 1" });
    expect(result.restaurants.map((r) => r.name)).toEqual(["Chaat Hub 1"]);
    for (const name of names(result)) expect(name).toMatch(/Masala Dosa/);
  });
  it.each([["prawn curries", /Prawn Curry/], ["chocolate brownies", /Chocolate Brownie/], ["choc", /Chocolate/]])(
    "finds %s", async (query, expected) => {
      const city = query.startsWith("prawn") ? "Chennai" : "Bengaluru";
      const found = names(await search({ city }, { query }));
      expect(found.length).toBeGreaterThan(0);
      for (const name of found) expect(name).toMatch(expected);
    },
  );
  it("understands 'chinese food', so an empty result is explained by soy and not by 'no match'", async () => {
    const result = await search({ diet: "veg", allergens: ["soy"], city: "Pune" }, { query: "chinese food" });
    expect(result).toMatchObject({ restaurants: [], text_matches: 125, filtered_out: { allergens: 125 } });
  });
  it("does not answer Hindi or symbols with the whole city", async () => {
    expect((await search({ city: "Chennai" }, { query: "बिरयानी" })).text_matches).toBe(0);
    await expect(search({}, { query: "!!!" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(search({}, { cuisine: "🍕" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await search({}, { query: " " })).text_matches).toBe(500);
  });
  it("says how many dishes match when it shows only five", async () => {
    const [hit] = (await search({ diet: "veg", city: "Delhi" }, { query: "Dragon Express 9" })).restaurants;
    expect(hit!.matching_dishes).toHaveLength(5);
    expect(hit!.total_matching_dishes).toBe(20);
  });
});

describe("search in a query string", () => {
  const parse = (query: string) => searchParams(new URLSearchParams(query));

  it("excludes every allergen, whether repeated or separated by commas", () => {
    expect(parse("exclude_allergens=egg&exclude_allergens=dairy,gluten&max_price=300&veg_only=true")).toEqual({
      exclude_allergens: ["egg", "dairy", "gluten"], max_price: 300, veg_only: true,
    });
  });
  it.each(["max_price=100&max_price=900", "max_price=", "max_price=%20", "limit=x", "veg_only=1", "exclude_allergen=dairy"])(
    "refuses ?%s", (query) => expect(() => parse(query)).toThrow(),
  );
});

describe("search for a shared table", () => {
  const people = async () => [
    await makeUser(db, { diet: "nonveg", allergens: ["soy"] }),
    { ...(await makeUser(db, { diet: "jain", city: "Mumbai" })), name: "Meher" },
    { ...(await makeUser(db, { diet: "veg", allergens: ["peanut", "dairy"] })), name: "Kabir" },
  ];
  const facts = async (dishId: string) =>
    (await db.query<DishFacts & { price: number }>(`SELECT * FROM dishes WHERE id = $1`, [dishId]))[0]!;

  it("shows each person only what they can eat, and shares only what everyone can", async () => {
    const eaters = await people();
    const { restaurants, left_out } = await searchForTable(db, eaters[0]!, eaters, { max_price: 300, limit: 20 });
    expect(restaurants.length).toBeGreaterThan(0);
    // Every open restaurant in the host's city is either shown or counted.
    expect(restaurants.length + left_out).toBe(18);
    for (const r of restaurants) {
      expect(r.options.map((o) => o.name)).toEqual(eaters.map((e) => e.name));
      expect(r.fewest_options).toBe(Math.min(...r.options.map((o) => o.dishes)));
      for (const [i, option] of r.options.entries())
        for (const example of option.examples) {
          const dish = await facts(example.dish_id);
          expect(dishViolations(dish, eaters[i]!)).toEqual([]);
          expect(dish.price).toBeLessThanOrEqual(300);
        }
      for (const shared of r.shareable) {
        const dish = await facts(shared.dish_id);
        for (const eater of eaters) expect(dishViolations(dish, eater)).toEqual([]);
      }
    }
    // First the places where everyone has different dishes to choose from, and the best rated of those on top.
    const rank = restaurants.map((r) => 10 * Math.min(...r.options.map((o) => o.examples.length)) + r.rating);
    expect(rank).toEqual([...rank].sort((a, b) => b - a));
  });
  it("lets the words choose the restaurant, and still counts everything there", async () => {
    const host = await makeUser(db);
    const { restaurants } = await searchForTable(db, host, [host], { query: "masala dosa", limit: 20 });
    expect(restaurants.map((r) => r.cuisine)).toEqual(["South Indian", "South Indian"]);
    expect(restaurants[0]!.options[0]!.dishes).toBe(25);
    expect(restaurants[0]!.options[0]!.examples[0]!.name).toMatch(/Masala Dosa/);
  });
  it("leaves out and counts places where one person can eat nothing", async () => {
    const [host, guest] = [await makeUser(db), { ...(await makeUser(db, { allergens: ["soy"] })), name: "Meher" }];
    const result = await searchForTable(db, host, [host, guest], { cuisine: "Chinese" });
    expect(result).toMatchObject({ restaurants: [], left_out: 3 });
    expect(result.note).toMatch(/^3 restaurants match, but at each of them somebody could eat nothing: Meher\./);
  });
  it("says so when no open place in the city has it", async () => {
    const host = await makeUser(db, { city: "Pune" });
    const result = await searchForTable(db, host, [host], { query: "biryani" });
    expect(result).toMatchObject({ restaurants: [], left_out: 0 });
    expect(result.note).toMatch(/^No open restaurant in Pune matches\. Cuisines here: Chinese, /);
  });
});

describe("demo logins", () => {
  it("gives Asha an order she repeats, and can be run again", async () => {
    await seedDemo(db);
    await seedDemo(db);
    const asha = await logIn(db, "asha@example.com", "rules-on-the-wall");
    expect(await logIn(db, "aarav@example.com", "rules-on-the-wall")).toMatchObject({ city: "Mumbai", budget: 500 });
    const orders = await db.query<{ dishes: string; total: number; sum: number; places: number }>(
      `SELECT string_agg(i.dish_id, ' ' ORDER BY i.dish_id) AS dishes, o.total, sum(i.price * i.quantity)::int AS sum,
              count(DISTINCT d.restaurant_id)::int AS places
       FROM orders o JOIN order_items i ON i.order_id = o.id JOIN dishes d ON d.id = i.dish_id
       WHERE o.user_id = $1 GROUP BY o.id`,
      [asha.id],
    );
    expect(orders).toHaveLength(5);
    expect(orders.filter((o) => o.dishes === "D1216 D1222")).toHaveLength(3);
    for (const order of orders) {
      expect(order).toMatchObject({ total: order.sum, places: 1 });
      expect(order.total).toBeLessThanOrEqual(asha.budget!);
      for (const id of order.dishes.split(" ")) {
        const [dish] = await db.query<DishFacts>(`SELECT * FROM dishes WHERE id = $1`, [id]);
        expect(dishViolations(dish!, asha)).toEqual([]);
      }
    }
  });
});
