import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tagFish } from "../src/db/seed";
import { CITIES, distanceKm, MAX_DELIVERY_KM, travelMinutes, type City } from "../src/domain/geo";
import { canCancel, statusAt, timeline } from "../src/domain/lifecycle";
import { dietAllows, dishViolations, normalizeAllergens, reconfirmReasons, type DishFacts } from "../src/domain/rules";

const dish = (over: Partial<DishFacts>): DishFacts => ({
  name: "Test dish", veg_type: "veg", jain_friendly: false, allergens: [], ...over,
});

describe("diet", () => {
  it.each([
    ["veg", "veg", false, true], ["veg", "egg", false, false], ["veg", "nonveg", false, false],
    ["jain", "veg", true, true], ["jain", "veg", false, false], ["jain", "nonveg", true, false],
    ["eggetarian", "egg", false, true], ["eggetarian", "nonveg", false, false],
    ["nonveg", "nonveg", false, true],
  ] as const)("%s user, %s dish, jain=%s -> %s", (diet, veg_type, jain_friendly, allowed) => {
    expect(dietAllows(diet, dish({ veg_type, jain_friendly }))).toBe(allowed);
  });
});

describe("allergens", () => {
  it("reports both an allergen and a diet conflict", () => {
    const codes = dishViolations(dish({ veg_type: "egg", allergens: ["egg"] }), { diet: "veg", allergens: ["egg"] });
    expect(codes.map((v) => v.code)).toEqual(["ALLERGEN_CONFLICT", "DIET_CONFLICT"]);
  });
  it("understands everyday words", () => {
    expect(normalizeAllergens(["Peanuts", "tree nuts", "milk", "prawns", "eggs"])).toEqual(
      ["dairy", "egg", "peanut", "shellfish", "tree_nut"],
    );
    expect(normalizeAllergens(["nuts"])).toEqual(["peanut", "tree_nut"]);
  });
  it("rejects an allergen the data cannot protect against", () => {
    expect(() => normalizeAllergens(["sesame"])).toThrow(/no data/);
  });
  it("tags fish dishes, which the dataset leaves untagged", () => {
    expect(tagFish({ name: "Fish Fry (Large)", allergens: [] }).allergens).toEqual(["fish"]);
    expect(tagFish({ name: "Idli Sambar", allergens: [] }).allergens).toEqual([]);
  });
});

describe("reconfirmation", () => {
  it.each([
    [2000, null, []], [2001, null, ["ABOVE_2000"]], [500, 500, []], [501, 500, ["OVER_BUDGET"]],
    [2500, 400, ["ABOVE_2000", "OVER_BUDGET"]], [2500, 5000, ["ABOVE_2000"]],
  ] as const)("total %s with budget %s -> %j", (total, budget, expected) => {
    expect(reconfirmReasons(total, budget)).toEqual(expected);
  });
});

describe("travel time", () => {
  it("is zero at the door and grows with distance", () => {
    const home = CITIES.Pune;
    expect(travelMinutes(home, home)).toBe(0);
    const near = travelMinutes({ lat: home.lat + 0.01, lng: home.lng }, home);
    const far = travelMinutes({ lat: home.lat + 0.05, lng: home.lng }, home);
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near);
  });
  it("every restaurant is within delivery range of its own city centre", () => {
    const restaurants = JSON.parse(readFileSync("data/raw/twiggy_genie_v1/restaurants.json", "utf8")) as
      { city: City; lat: number; lng: number }[];
    for (const r of restaurants) expect(distanceKm(r, CITIES[r.city])).toBeLessThan(MAX_DELIVERY_KM);
  });
});

describe("order lifecycle", () => {
  const placed_at = new Date("2026-12-24T12:00:00Z");
  const order = { placed_at, cancelled_at: null, prep_minutes: 20, travel_minutes: 10 };
  const after = (minutes: number) => statusAt(order, new Date(placed_at.getTime() + minutes * 60_000), 1);
  it("moves through every stage in order", () => {
    expect([0, 1, 2, 21.9, 22, 31.9, 32].map(after)).toEqual([
      "PLACED", "ACCEPTED", "PREPARING", "PREPARING", "OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED",
    ]);
  });
  it("runs faster at a higher simulation speed", () => {
    expect(timeline(order, 10).at(-1)!.at.getTime() - placed_at.getTime()).toBe(3.2 * 60_000);
  });
  it("can be cancelled only before it leaves the restaurant", () => {
    expect(canCancel("PREPARING")).toBe(true);
    expect(canCancel("OUT_FOR_DELIVERY")).toBe(false);
    expect(canCancel("CANCELLED")).toBe(false);
  });
});
