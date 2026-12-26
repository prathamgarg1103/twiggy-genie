import { z } from "zod";
import { STAGES } from "../domain/lifecycle";
import { ALLERGENS, DIETS, type ReconfirmReason } from "../domain/rules";

/**
 * Typed inputs and outputs for the MCP tools. REST reuses the inputs, and the
 * services, Genie and the web app take their types from here, so changing a
 * tool's output is a compile error everywhere it matters.
 */

const exclude_allergens = z
  .array(z.string().max(40))
  .max(20)
  .optional()
  .describe("Extra allergens to avoid for this request. Those in the user's profile are always excluded.");

const cuisine = z
  .string()
  .max(50)
  .optional()
  .describe("One of: South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Seafood, Desserts.");
const max_price = z.number().positive().optional().describe("Highest price in rupees for one dish.");
const limit = z.number().int().min(1).max(20).optional().describe("How many restaurants to return. Default 5.");

/**
 * How every tool and route reads its input. Extra arguments, such as the restaurant of a dish, are harmless and
 * ignored, so a client that sends more than we need still works. A misspelt allergy or diet filter is an error:
 * dropping it silently could put somebody's allergen on the plate.
 */
export function inputObject<S extends z.ZodRawShape>(shape: S) {
  const aboutSafety = /allerg|avoid|exclud|without|diet|veg|jain|free$|^no_/i;
  return z.looseObject(shape).check((ctx) => {
    for (const key of Object.keys(ctx.value)) {
      if (key in shape || !aboutSafety.test(key)) continue;
      ctx.issues.push({
        code: "custom", input: ctx.value, path: [key],
        message: `Unknown argument "${key}". The arguments are: ${Object.keys(shape).join(", ")}.`,
      });
    }
  });
}

/**
 * At a shared table a name reaches other people's Genie, so it is untrusted text in their prompt. Keeping it short
 * and plain limits what it can carry. What actually protects an order is that code checks every dish and the user's
 * own yes. This is refine() and not regex(), because some MCP clients refuse every tool over a pattern like this.
 */
export const personName = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .refine(
    (name) => /^[\p{L}\p{M}\p{N} .'-]+$/u.test(name),
    "Use only letters, numbers, spaces, dots, apostrophes and hyphens.",
  )
  .refine((name) => name.toLowerCase() !== "everyone", "Use another name. Everyone means the whole table.");

export const searchInput = {
  query: z
    .string()
    .max(100)
    .optional()
    .describe("Words from the name of a dish or restaurant, e.g. 'paneer biryani'. Taste, price and speed have their own filters."),
  cuisine,
  veg_only: z.boolean().optional().describe("Only vegetarian dishes. The user's own diet is always applied anyway."),
  max_price,
  min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating."),
  max_eta_minutes: z.number().positive().optional().describe("Longest delivery time, preparation plus travel."),
  min_spice: z.number().int().min(0).max(5).optional().describe("0 is not spicy, 5 is hottest. Use 3 for 'spicy'."),
  max_spice: z.number().int().min(0).max(5).optional().describe("Use 1 for 'mild'."),
  exclude_allergens,
  include_closed: z.boolean().optional().describe("Also show closed restaurants, which cannot take orders."),
  sort_by: z.enum(["rating", "price", "eta"]).optional(),
  limit,
};

export const menuInput = {
  restaurant_id: z.string().describe("Restaurant id such as R001."),
  exclude_allergens,
};

export const addToCartInput = {
  dish_id: z.string().describe("Dish id such as D0001, from search_restaurants or get_menu."),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z
    .boolean()
    .default(false)
    .describe("Empty the cart first. Use only after the user agrees to switch restaurants."),
  exclude_allergens,
};

export const updateCartInput = {
  dish_id: z.string().describe("Dish id from view_cart."),
  quantity: z.number().int().min(0).max(50).describe("The new quantity. 0 removes the dish."),
};

/** Added to the search and cart tools of everybody except a guest, who can only choose for themselves. */
export const forGuestInput = {
  for_guest: z
    .string()
    .max(40)
    .optional()
    .describe(
      "Whose dish this is: a name from add_people or view_cart, or 'everyone' for a dish the whole table shares. Leave out for the user's own.",
    ),
};

export const orderIdInput = { order_id: z.string().describe("The id from place_order or list_orders.") };

export const placeInput = {
  confirmation_id: z
    .string()
    .describe(
      "The newest confirmation_id: from preview_order or, after RECONFIRMATION_REQUIRED, from that answer. Older ids stop working.",
    ),
};

export const addAllergyInput = {
  allergen: z.string().max(40).describe("What the user is allergic to, in English, e.g. 'peanut' or 'milk'."),
};

export const addPeopleInput = {
  people: z
    .array(
      inputObject({
        name: personName.describe("What the user calls them, e.g. 'Mother' or 'Rohan'. Do not ask for it."),
        diet: z.enum(DIETS).optional().describe("Leave out if the user did not say. They then eat like the user."),
        allergens: z
          .array(z.string().max(40))
          .max(20)
          .optional()
          .describe("What they must not eat, in English, e.g. ['peanut', 'milk']."),
      }),
    )
    .min(1)
    .max(5)
    .describe("Everyone else who eats. The user already has a seat."),
};

export const tableSearchInput = {
  query: z.string().max(100).optional().describe("Words from a dish or restaurant name."),
  cuisine,
  max_price,
  limit,
};

const vegType = z.enum(["veg", "egg", "nonveg"]);
const allergenList = z.array(z.enum(ALLERGENS));
const restaurantRef = z.object({ restaurant_id: z.string(), name: z.string() });

const dish = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number(),
  veg_type: vegType,
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: allergenList,
  rating: z.number(),
  eta_minutes: z.number(),
});

const budget = z.number().nullable().describe("The user's usual budget per order in rupees, or null for none.");

export const searchOutput = {
  city: z.string(),
  budget,
  restaurants: z.array(
    z.object({
      restaurant_id: z.string(),
      name: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      is_open: z.boolean(),
      matching_dishes: z.array(dish).describe("The best 5 at most. get_menu has the rest."),
      total_matching_dishes: z.number(),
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
    .describe("How many of those dishes each rule removed."),
  note: z.string().optional().describe("Only when nothing was found: why, and what comes closest."),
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
  budget,
  dishes: z.array(dish.extend({ allowed_for_user: z.boolean(), blocked_reasons: z.array(z.string()) })),
};

const reasons = z.array(z.enum(["ABOVE_2000", "OVER_BUDGET"]));
const eatenBy = z.string().optional().describe("At a shared table: who eats it, or 'everyone'.");

export const cartOutput = {
  restaurant: restaurantRef.nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      veg_type: vegType,
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
      for: eatenBy,
    }),
  ),
  total: z.number(),
  budget,
  eta_minutes: z.number().nullable(),
  needs_extra_confirmation: reasons,
  problems: z.array(z.string()).describe("Why this cart cannot be ordered right now. Empty when it can."),
  guests: z
    .array(
      z.object({
        name: z.string(),
        diet: z.enum(DIETS),
        allergens: allergenList,
        amount: z
          .number()
          .describe("What they pay: their own dishes and an equal part of the shared ones. 0 if the user pays for them."),
      }),
    )
    .optional()
    .describe("Everyone at the shared table with their rules, host first. Absent when the user orders alone."),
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
  restaurant: restaurantRef,
  total: z.number(),
  address: z.string(),
  placed_at: z.string(),
  eta_minutes: z
    .number()
    .nullable()
    .describe("Minutes left until delivery on the simulated clock. 0 once delivered, null once cancelled."),
  can_cancel: z.boolean(),
  timeline: z.array(z.object({ status: z.enum(STAGES), at: z.string(), reached: z.boolean() })),
  items: z.array(
    z.object({ dish_id: z.string(), name: z.string(), price: z.number(), quantity: z.number(), for: eatenBy }),
  ),
};

export const placeOutput = {
  status: z.enum(["PLACED", "RECONFIRMATION_REQUIRED"]),
  message: z.string().describe("What happened and what to do next."),
  order: z.object(orderOutput).optional().describe("Present only when the order was placed."),
  reasons: reasons.optional().describe("Why the user must be asked again. No order exists yet."),
  total: z.number().optional(),
  budget: z.number().nullable().optional(),
  confirmation_id: z.string().optional().describe("The new id to use once the user has agreed again."),
  expires_at: z.string().optional(),
};

export const listOrdersOutput = {
  orders: z
    .array(
      z.object({
        order_id: z.string(),
        status: z.enum([...STAGES, "CANCELLED"]),
        restaurant: restaurantRef,
        total: z.number(),
        placed_at: z.string(),
        items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number() })),
      }),
    )
    .describe("Newest first, 20 at most."),
  usual: z
    .object({
      restaurant: restaurantRef,
      items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number() })),
      times_ordered: z.number(),
    })
    .nullable()
    .describe("The exact order this user has repeated most often, or null if they never repeated one."),
};

export const addAllergyOutput = {
  allergens: allergenList.describe("The user's full allergen list after the change."),
  cart_problems: z.array(z.string()).describe("Dishes already in the cart that now break a rule."),
};

const tableDish = z.object({ dish_id: z.string(), name: z.string(), price: z.number() });

export const tableSearchOutput = {
  restaurants: z
    .array(
      z.object({
        restaurant_id: z.string(),
        name: z.string(),
        cuisine: z.string(),
        rating: z.number(),
        eta_minutes: z.number().describe("For its quickest dish that somebody at the table can eat."),
        fewest_options: z.number().describe("How many dishes the person with the least choice can eat here."),
        options: z
          .array(z.object({ name: z.string(), dishes: z.number(), examples: z.array(tableDish) }))
          .describe("For each person: how many dishes they can eat here, with up to 3 examples."),
        shareable: z.array(tableDish).describe("Up to 3 dishes that are safe for everyone at the table."),
      }),
    )
    .describe("Only places where everyone can eat something. Those with a real choice for everyone come first, best rated on top."),
  left_out: z.number().describe("Matching restaurants removed because at least one person could eat nothing there."),
  note: z.string().optional().describe("Only when nothing was found: why."),
};

type Of<S extends z.ZodRawShape> = z.output<z.ZodObject<S>>;
export type SearchFilters = Of<typeof searchInput>;
export type TableSearchFilters = Of<typeof tableSearchInput>;
export type SearchResult = Of<typeof searchOutput>;
export type MenuResult = Of<typeof menuOutput>;
export type CartView = Of<typeof cartOutput>;
export type OrderPreview = Of<typeof previewOutput>;
export type OrderView = Of<typeof orderOutput>;
/** MCP needs one flat object in placeOutput. In our own code these are two separate cases. */
export type PlaceResult =
  | { status: "PLACED"; message: string; order: OrderView }
  | {
      status: "RECONFIRMATION_REQUIRED";
      message: string;
      reasons: ReconfirmReason[];
      total: number;
      budget: number | null;
      confirmation_id: string;
      expires_at: string;
    };
export type OrderHistory = Of<typeof listOrdersOutput>;
export type AllergyResult = Of<typeof addAllergyOutput>;
export type TableSearchResult = Of<typeof tableSearchOutput>;
