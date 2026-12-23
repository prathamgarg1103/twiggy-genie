import type { City } from "../domain/geo";
import type { Allergen, Diet } from "../domain/rules";
import type { CartView, OrderView } from "../mcp/schemas";

/** JSON shapes that only the web app uses. Tool outputs live in src/mcp/schemas.ts. */

export interface Seat {
  name: string;
  diet: Diet;
  allergens: Allergen[];
  /** This person's share of the bill in rupees. */
  amount: number;
  is_you: boolean;
  is_host: boolean;
}

/** The table and its bill. Someone eating alone gets one seat and no invite code. */
export interface TableView {
  /** The last part of the invite link, /t/<code>. Null until the user opens a shared table. */
  invite_code: string | null;
  /** The host picks the restaurant and places the order. True when eating alone. */
  is_host: boolean;
  /** Host first, then guests in the order they joined. */
  seats: Seat[];
  /** The whole table's cart. */
  cart: CartView;
  /** The newest order placed from this table, or by this user when alone. */
  order: OrderView | null;
}

/** What someone holding an invite link may see before they sit down. */
export interface InviteView {
  host: string;
  city: City;
  restaurant: string | null;
  seats_taken: number;
}
