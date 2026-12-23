import { z } from "zod";
import { CITY_NAMES } from "../domain/geo";
import { DIETS } from "../domain/rules";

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
  .regex(/^[\p{L}\p{M} .'-]+$/u, "Use only letters, spaces, dots, apostrophes and hyphens.");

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
