import type { UIMessage } from "ai";
import type * as s from "../mcp/schemas";
import type { PersonInput } from "../services/table";

/** A tool call that Twiggy refused, such as a dish that breaks the user's diet. */
export interface Refusal {
  error: { code: string; message: string };
}

interface Call<Input, Output> {
  input: Input;
  output: Output | Refusal;
}

/** Every tool that can appear in a chat, with what goes in and what comes out. */
export type GenieTools = {
  search_restaurants: Call<s.SearchFilters & { for_guest?: string }, s.SearchResult>;
  get_menu: Call<{ restaurant_id: string; exclude_allergens?: string[]; for_guest?: string }, s.MenuResult>;
  add_people: Call<{ people: PersonInput[] }, s.CartView>;
  find_restaurants_for_table: Call<s.TableSearchFilters, s.TableSearchResult>;
  add_to_cart: Call<
    { dish_id: string; quantity?: number; replace_cart?: boolean; exclude_allergens?: string[]; for_guest?: string },
    s.CartView
  >;
  update_cart_item: Call<{ dish_id: string; quantity: number; for_guest?: string }, s.CartView>;
  view_cart: Call<Record<string, never>, s.CartView>;
  add_allergy: Call<{ allergen: string }, s.AllergyResult>;
  preview_order: Call<Record<string, never>, s.OrderPreview>;
  place_order: Call<{ confirmation_id: string }, s.PlaceResult>;
  track_order: Call<{ order_id: string }, s.OrderView>;
  cancel_order: Call<{ order_id: string }, s.OrderView>;
  list_orders: Call<Record<string, never>, s.OrderHistory>;
  /** Genie's own tool, not Twiggy's: one question with a few ready answers. */
  ask_user: Call<{ question: string; options: string[] }, { waiting: true }>;
};

export type ToolName = keyof GenieTools;

/** What one reply cost. Shown under the reply and added up by the evals. */
export interface TurnStats {
  /** Null when code answered on its own and no model was called. */
  model: string | null;
  ms: number;
  model_calls: number;
  input_tokens: number;
  output_tokens: number;
}

export type GenieMessage = UIMessage<TurnStats, Record<string, never>, GenieTools>;

export const isRefusal = (output: object): output is Refusal => "error" in output;
