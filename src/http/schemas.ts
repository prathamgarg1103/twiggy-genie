import { z } from "zod";
import { AppError } from "../domain/errors";
import { CITY_NAMES } from "../domain/geo";
import { DIETS } from "../domain/rules";
import { inputObject, menuInput, searchInput, type SearchFilters } from "../mcp/schemas";

const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  bombay: "Mumbai",
  "new delhi": "Delhi",
  madras: "Chennai",
};

/** Accepts "mumbai", " Mumbai " or "Bombay", but still only the six cities we serve. */
export const city = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const typed = value.trim().toLowerCase();
  return CITY_NAMES.find((c) => c.toLowerCase() === typed) ?? CITY_ALIASES[typed] ?? value;
}, z.enum(CITY_NAMES));

const diet = z.enum(DIETS);
const allergens = z.array(z.string().max(40)).max(20);
const budget = z.number().int().positive().max(1_000_000).nullable();

/**
 * At a shared table your name reaches other people's Genie, so it is untrusted text in
 * their prompt. Keeping it short and to letters limits what it can carry. What actually
 * protects an order is that code checks every dish and the user's own yes.
 */
const personName = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[\p{L}\p{M} .'-]+$/u, "Use only letters, spaces, dots, apostrophes and hyphens.")
  .refine((name) => name.toLowerCase() !== "everyone", "Use another name. Everyone means the whole table.");

/** The contest's sample body leaves city as "", so an empty city means Bengaluru here. */
export const evalTokenBody = z.object({
  diet,
  allergens: allergens.default([]),
  city: z.preprocess((value) => (value === undefined || value === "" ? "Bengaluru" : value), city),
  budget: budget.default(null),
});

/** No defaults: a missing allergens field must be an error, never a silently emptied list. */
export const profileBody = z.object({
  name: personName,
  diet,
  allergens,
  city,
  address: z.string().trim().min(5).max(300),
  budget,
});

/** Someone sitting down without an account. */
export const guestBody = profileBody.omit({ address: true });

/** A friend joining a shared table. The food goes to the host's address in the host's city. */
export const joinBody = guestBody.omit({ city: true });

export const loginBody = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

export const signupBody = profileBody.extend({
  email: z.email().max(254),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
});

const isNumber = new Set(["max_price", "min_rating", "max_eta_minutes", "min_spice", "max_spice", "limit"]);
const isBoolean = new Set(["veg_only", "include_closed"]);

/** Query strings are all text, so convert them before the shared schema checks them. */
export function searchParams(params: URLSearchParams): SearchFilters {
  const parsed: Record<string, unknown> = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    const value = values[0]!;
    if (key === "exclude_allergens") parsed[key] = values.flatMap((v) => v.split(","));
    else if (values.length > 1) throw new AppError("INVALID_INPUT", `Send ${key} only once.`);
    // Number("") is 0, which would turn an empty max_price into "nothing matches".
    else if (isNumber.has(key)) parsed[key] = value.trim() === "" ? value : Number(value);
    else if (isBoolean.has(key)) parsed[key] = value === "true" ? true : value === "false" ? false : value;
    else parsed[key] = value;
  }
  return inputObject(searchInput).parse(parsed);
}

const { restaurant_id: _, ...menuFilters } = menuInput;

/** `?exclude_allergens=dairy,soy` for a menu, with the same meaning as in the MCP tool. */
export function menuParams(params: URLSearchParams): { exclude_allergens?: string[] } {
  const parsed: Record<string, unknown> = Object.fromEntries(params);
  if (params.has("exclude_allergens")) parsed.exclude_allergens = params.getAll("exclude_allergens").flatMap((v) => v.split(","));
  return inputObject(menuFilters).parse(parsed);
}
