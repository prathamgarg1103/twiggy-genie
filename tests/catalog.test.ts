import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { getMenu, searchRestaurants } from "../src/services/catalog";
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
  it("hides Fish Fry from someone allergic to fish", async () => {
    const user = await makeUser(db, { allergens: ["fish"], city: "Chennai" });
    const result = await searchRestaurants(db, user, { query: "fish fry" });
    expect(result.restaurants).toEqual([]);
    expect(result.filtered_out.allergens).toBeGreaterThan(0);
  });
  it("shows a full menu with blocked dishes marked", async () => {
    const menu = await getMenu(db, await makeUser(db, { diet: "jain" }), "R001");
    expect(menu.dishes).toHaveLength(25);
    for (const d of menu.dishes) expect(d.allowed_for_user).toBe(d.jain_friendly && d.veg_type === "veg");
  });
});
