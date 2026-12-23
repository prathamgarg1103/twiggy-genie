import { z } from "zod";
import { STAGES } from "../domain/lifecycle";
import { ALLERGENS } from "../domain/rules";

/** Typed inputs and outputs for the MCP tools. REST reuses the input schemas. */

export const searchInput = {
  query: z.string().max(100).optional().describe("Words from a dish or restaurant name, e.g. 'paneer biryani'."),
  cuisine: z
    .string()
    .max(50)
    .optional()
    .describe("One of: South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Seafood, Desserts."),
  veg_only: z.boolean().optional().describe("Only vegetarian dishes. The user's own diet is always applied anyway."),
  max_price: z.number().positive().optional().describe("Highest price in rupees for one dish."),
  min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating."),
  max_eta_minutes: z.number().positive().optional().describe("Longest delivery time, preparation plus travel."),
  min_spice: z.number().int().min(0).max(5).optional().describe("0 is not spicy, 5 is hottest. Use 3 for 'spicy'."),
  max_spice: z.number().int().min(0).max(5).optional().describe("Use 1 for 'mild'."),
  exclude_allergens: z
    .array(z.string())
    .optional()
    .describe("Extra allergens to avoid for this request. Those in the user's profile are always excluded."),
  include_closed: z.boolean().optional().describe("Also show closed restaurants, which cannot take orders."),
  sort_by: z.enum(["rating", "price", "eta"]).optional(),
  limit: z.number().int().min(1).max(20).optional().describe("How many restaurants to return. Default 5."),
};

export const addToCartInput = {
  dish_id: z.string().describe("Dish id such as D0001, from search_restaurants or get_menu."),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z
    .boolean()
    .default(false)
    .describe("Empty the cart first. Use only after the user agrees to switch restaurants."),
};

export const updateCartInput = {
  dish_id: z.string(),
  quantity: z.number().int().min(0).max(50).describe("The new quantity. 0 removes the dish."),
};

const dish = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.enum(ALLERGENS)),
  rating: z.number(),
  eta_minutes: z.number(),
});

export const searchOutput = {
  city: z.string(),
  restaurants: z.array(
    z.object({
      restaurant_id: z.string(),
      name: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      is_open: z.boolean(),
      matching_dishes: z.array(dish),
    }),
  ),
  total_restaurants: z.number(),
  text_matches: z.number().describe("Dishes in the city matching the words and cuisine, before any other rule."),
  filtered_out: z
    .object({
      diet: z.number(),
      allergens: z.number(),
      closed: z.number(),
      price: z.number(),
      eta: z.number(),
      other_filters: z.number(),
    })
    .describe("How many of those dishes each rule removed. Use it to explain an empty result."),
};

export const menuOutput = {
  restaurant_id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  delivers_to_user: z.boolean(),
  dishes: z.array(dish.extend({ allowed_for_user: z.boolean(), blocked_reasons: z.array(z.string()) })),
};

const reasons = z.array(z.enum(["ABOVE_2000", "OVER_BUDGET"]));

export const cartOutput = {
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }).nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
    }),
  ),
  total: z.number(),
  budget: z.number().nullable(),
  eta_minutes: z.number().nullable(),
  needs_extra_confirmation: reasons,
  problems: z.array(z.string()).describe("Why this cart cannot be ordered right now. Empty when it can."),
};

export const previewOutput = {
  confirmation_id: z.string(),
  expires_at: z.string(),
  address: z.string(),
  cart: z.object(cartOutput),
};

export const orderOutput = {
  order_id: z.string(),
  status: z.enum([...STAGES, "CANCELLED"]),
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  total: z.number(),
  address: z.string(),
  eta_minutes: z.number(),
  can_cancel: z.boolean(),
  timeline: z.array(z.object({ status: z.enum(STAGES), at: z.string(), reached: z.boolean() })),
  items: z.array(z.object({ dish_id: z.string(), name: z.string(), price: z.number(), quantity: z.number() })),
};

export const placeOutput = {
  status: z.enum(["PLACED", "RECONFIRMATION_REQUIRED"]),
  order: z.object(orderOutput).optional().describe("Present only when the order was placed."),
  reasons: reasons.optional().describe("Why the user must be asked again. No order exists yet."),
  total: z.number().optional(),
  budget: z.number().nullable().optional(),
  confirmation_id: z.string().optional().describe("The new id to use once the user has agreed again."),
  expires_at: z.string().optional(),
};
