import { z } from "zod";
import { CITY_NAMES } from "../domain/geo";
import { DIETS } from "../domain/rules";

/** Accepts "mumbai" or " Mumbai " but still only the six cities we serve. */
export const city = z.preprocess(
  (v) => (typeof v === "string" ? (CITY_NAMES.find((c) => c.toLowerCase() === v.trim().toLowerCase()) ?? v) : v),
  z.enum(CITY_NAMES),
);
const budget = z.number().int().positive().nullable().default(null);
const diet = z.enum(DIETS);
const allergens = z.array(z.string()).default([]);

export const evalTokenBody = z.object({ diet, allergens, city, budget });

export const profileBody = z.object({
  name: z.string().trim().min(1).max(80),
  diet,
  allergens,
  city,
  address: z.string().trim().min(5).max(300),
  budget,
});

export const loginBody = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

export const signupBody = profileBody.extend({
  email: z.email().max(254),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
});
