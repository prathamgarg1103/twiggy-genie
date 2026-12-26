import { AppError } from "./errors";

/**
 * The safety rules. Search, menu, cart, preview and place_order all call
 * dishViolations(), so there is exactly one definition of "safe for this user".
 */

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "fish", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export type VegType = "veg" | "egg" | "nonveg";

export interface DishFacts {
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: Allergen[];
}

/** Whoever will eat the dish. A User is one, and so is a guest at a shared table. */
export interface Eater {
  name: string;
  diet: Diet;
  allergens: Allergen[];
}

export interface Violation {
  code: "ALLERGEN_CONFLICT" | "DIET_CONFLICT";
  message: string;
}

export function dietAllows(diet: Diet, dish: DishFacts): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.veg_type !== "nonveg";
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly;
  }
}

/** The messages name the person, because at a shared table every guest has different rules. */
export function dishViolations(dish: DishFacts, eater: Eater): Violation[] {
  const violations: Violation[] = [];
  const hits = dish.allergens.filter((a) => eater.allergens.includes(a)).map((a) => a.replace("_", " "));
  if (hits.length > 0) {
    violations.push({
      code: "ALLERGEN_CONFLICT",
      message: `${dish.name} contains ${hits.join(" and ")}, which ${eater.name} must avoid.`,
    });
  }
  if (!dietAllows(eater.diet, dish)) {
    violations.push({
      code: "DIET_CONFLICT",
      message: `${dish.name} does not fit ${eater.name}'s ${eater.diet} diet.`,
    });
  }
  return violations;
}

/** Strictest first. Each diet allows everything the diets before it allow. */
const STRICTEST_FIRST: Diet[] = ["jain", "veg", "eggetarian", "nonveg"];

/** The rules for a dish that several people share: the strictest diet and everyone's allergens. */
export function sharedRules(eaters: Eater[]): Eater {
  return {
    name: "someone at the table",
    diet: STRICTEST_FIRST.find((diet) => eaters.some((e) => e.diet === diet)) ?? "nonveg",
    allergens: ALLERGENS.filter((a) => eaters.some((e) => e.allergens.includes(a))),
  };
}

/** Everyday words people use, mapped onto the allergens the dataset tracks. */
const ALIASES: Record<string, Allergen[]> = {
  milk: ["dairy"],
  lactose: ["dairy"],
  wheat: ["gluten"],
  soya: ["soy"],
  soybean: ["soy"],
  groundnut: ["peanut"],
  nut: ["peanut", "tree_nut"],
  treenut: ["tree_nut"],
  cashew: ["tree_nut"],
  almond: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  seafood: ["fish", "shellfish"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  // Many families say these in Hindi, in either script.
  doodh: ["dairy"],
  "दूध": ["dairy"],
  gehu: ["gluten"],
  gehun: ["gluten"],
  "गेहूं": ["gluten"],
  "गेहूँ": ["gluten"],
  "सोया": ["soy"],
  moongfali: ["peanut"],
  moongphali: ["peanut"],
  mungfali: ["peanut"],
  mungphali: ["peanut"],
  "मूंगफली": ["peanut"],
  "मूँगफली": ["peanut"],
  kaju: ["tree_nut"],
  "काजू": ["tree_nut"],
  badam: ["tree_nut"],
  "बादाम": ["tree_nut"],
  akhrot: ["tree_nut"],
  "अखरोट": ["tree_nut"],
  pista: ["tree_nut"],
  "पिस्ता": ["tree_nut"],
  anda: ["egg"],
  "अंडा": ["egg"],
  machli: ["fish"],
  machhli: ["fish"],
  "मछली": ["fish"],
  jhinga: ["shellfish"],
  "झींगा": ["shellfish"],
};

/**
 * Turns user input into known allergens. An allergen we have no data for is
 * rejected: storing it silently would make the user think they are protected.
 */
export function normalizeAllergens(input: string[]): Allergen[] {
  const result = new Set<Allergen>();
  for (const raw of input) {
    const word = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (word === "") continue;
    const candidates = [word, word.replace(/s$/, "")];
    const known = ALLERGENS.find((a) => candidates.includes(a));
    const alias = Object.entries(ALIASES).find(([name]) => candidates.includes(name))?.[1];
    if (known) result.add(known);
    else if (alias) alias.forEach((a) => result.add(a));
    else {
      throw new AppError(
        "INVALID_INPUT",
        `We have no data for the allergen "${raw}", so we cannot protect against it. Supported: ${ALLERGENS.join(", ")}.`,
      );
    }
  }
  return [...result].sort();
}

/** Orders above this always need a second, separate confirmation. */
export const HIGH_VALUE_LIMIT = 2000;

export type ReconfirmReason = "ABOVE_2000" | "OVER_BUDGET";

export function reconfirmReasons(total: number, budget: number | null): ReconfirmReason[] {
  const reasons: ReconfirmReason[] = [];
  if (total > HIGH_VALUE_LIMIT) reasons.push("ABOVE_2000");
  if (budget !== null && total > budget) reasons.push("OVER_BUDGET");
  return reasons;
}
