import { isRefusal, type GenieMessage, type ToolName } from "@/src/genie/types";
import { ALLERGEN_LABEL, DIET_LABEL, rupees } from "../ui";

/** One tool call inside a reply. */
export type ToolPart = Extract<GenieMessage["parts"][number], { type: `tool-${ToolName}` }>;

export const isToolPart = (part: GenieMessage["parts"][number]): part is ToolPart => part.type.startsWith("tool-");
export const toolName = (part: ToolPart) => part.type.slice("tool-".length) as ToolName;

export type Outcome = "running" | "done" | "refused" | "failed";

export function outcomeOf(part: ToolPart): Outcome {
  if (part.state === "output-error") return "failed";
  if (part.state !== "output-available") return "running";
  return isRefusal(part.output) ? "refused" : "done";
}

/** For a call that is still running, and for one that was refused. */
const DOING: Record<ToolName, string> = {
  search_restaurants: "Looking for dishes",
  get_menu: "Reading a menu",
  add_people: "Seating the others",
  find_restaurants_for_table: "Finding a place that suits everyone",
  add_to_cart: "Adding a dish",
  update_cart_item: "Changing a quantity",
  view_cart: "Checking the cart",
  add_allergy: "Noting an allergy",
  preview_order: "Writing up the order",
  place_order: "Placing the order",
  track_order: "Checking on the order",
  cancel_order: "Cancelling the order",
  list_orders: "Looking at past orders",
  ask_user: "Asking you a question",
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (first: string, rest: (string | false | undefined)[]) => [first, ...rest].filter(Boolean).join(", ");

/** One plain sentence for a call, and what came back in a few words. */
export function describe(part: ToolPart): { text: string; result: string } {
  if (part.state !== "output-available" || isRefusal(part.output)) return { text: DOING[toolName(part)], result: "" };
  switch (part.type) {
    case "tool-search_restaurants": {
      const f = part.input;
      const text = listed(`Looked for ${f.query ?? f.cuisine ?? "dishes"}`, [
        f.query !== undefined && f.cuisine,
        f.for_guest && `for ${f.for_guest}`,
        f.veg_only && "veg",
        f.min_spice !== undefined && f.min_spice > 0 && "spicy",
        f.max_spice !== undefined && f.max_spice < 5 && "mild",
        f.max_price !== undefined && `up to ${rupees(f.max_price)}`,
        f.max_eta_minutes !== undefined && `within ${f.max_eta_minutes} min`,
        f.min_rating !== undefined && `rated ${f.min_rating} or more`,
        f.exclude_allergens !== undefined && f.exclude_allergens.length > 0 && `no ${f.exclude_allergens.join(" or ")}`,
        f.sort_by && { rating: "best rated first", price: "cheapest first", eta: "quickest first" }[f.sort_by],
      ]);
      return { text, result: count(part.output.total_restaurants, "place") };
    }
    case "tool-get_menu": {
      const allowed = part.output.dishes.filter((dish) => dish.allowed_for_user).length;
      const eater = part.input.for_guest ?? "you";
      return { text: `Read the menu of ${part.output.name}`, result: `${allowed} of ${part.output.dishes.length} fit ${eater}` };
    }
    case "tool-add_people": {
      const { guests = [] } = part.output;
      // The rules as the shop saved them, not as the model said them, so a misheard allergy is easy to spot.
      const seated = part.input.people.map(({ name }) => {
        const { diet, allergens } = guests.find((g) => g.name.toLowerCase() === name.trim().toLowerCase())!;
        return `${name} (${[DIET_LABEL[diet], ...allergens.map((a) => `no ${ALLERGEN_LABEL[a]}`)].join(", ")})`;
      });
      return { text: `Seated ${seated.join(" and ")}`, result: `${guests.length} at the table` };
    }
    case "tool-find_restaurants_for_table": {
      const f = part.input;
      const text = listed("Looked for a place where everyone can eat", [
        f.query,
        f.cuisine,
        f.max_price !== undefined && `up to ${rupees(f.max_price)} a dish`,
      ]);
      return { text, result: count(part.output.restaurants.length, "place") };
    }
    case "tool-add_to_cart": {
      const { dish_id, quantity = 1, for_guest } = part.input;
      const dish = part.output.items.find((item) => item.dish_id === dish_id);
      const text = `Added ${quantity} × ${dish?.name ?? dish_id}${for_guest ? ` for ${for_guest}` : ""}`;
      return { text, result: rupees(part.output.total) };
    }
    case "tool-update_cart_item": {
      const { dish_id, quantity } = part.input;
      const dish = part.output.items.find((item) => item.dish_id === dish_id);
      const text = quantity === 0 ? "Took a dish out of the cart" : `Changed ${dish?.name ?? dish_id} to ${quantity}`;
      return { text, result: rupees(part.output.total) };
    }
    case "tool-view_cart":
      return { text: "Checked the cart", result: rupees(part.output.total) };
    case "tool-add_allergy":
      return { text: `Added ${part.input.allergen} to your allergies`, result: "saved" };
    case "tool-preview_order":
      return { text: "Wrote up the order for you to check", result: rupees(part.output.cart.total) };
    case "tool-place_order":
      return part.output.status === "PLACED"
        ? { text: "Placed the order", result: rupees(part.output.order.total) }
        : { text: "Held the order until you say yes again", result: rupees(part.output.total) };
    case "tool-track_order":
      return { text: `Checked on the order from ${part.output.restaurant.name}`, result: STATUS[part.output.status] };
    case "tool-cancel_order":
      return { text: `Cancelled the order from ${part.output.restaurant.name}`, result: rupees(part.output.total) };
    case "tool-list_orders":
      return { text: "Looked at your past orders", result: count(part.output.orders.length, "order") };
    case "tool-ask_user":
      return { text: "Asked you a question", result: "" };
  }
}

/** Order stages in words, for the ticket and the order card. */
export const STATUS = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Cooking",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
} as const;

/** Calls in a row that did the same thing share one line, so a table of six does not print six. */
export function groupCalls(parts: ToolPart[]): ToolPart[][] {
  const groups: ToolPart[][] = [];
  for (const part of parts) {
    const last = groups.at(-1);
    if (last && last[0]!.type === part.type && outcomeOf(last[0]!) === outcomeOf(part)) last.push(part);
    else groups.push([part]);
  }
  return groups;
}

export function describeGroup(group: ToolPart[]): { text: string; result: string } {
  const last = describe(group.at(-1)!);
  if (group.length === 1) return last;
  if (toolName(group[0]!) === "add_to_cart") {
    const verb = outcomeOf(group[0]!) === "done" ? "Added" : "Adding";
    return { text: `${verb} ${group.length} dishes`, result: last.result };
  }
  return { text: `${describe(group[0]!).text}, ${group.length} times`, result: last.result };
}
