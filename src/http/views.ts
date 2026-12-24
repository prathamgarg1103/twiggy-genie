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
  /** Host first. */
  seats: Seat[];
  /** The whole table's cart. */
  cart: CartView;
  /** The order lying on the table: one that is still on its way, or else the newest of the last hours. */
  order: OrderView | null;
  /** The newest orders this user may see, so that every order card in the chat can show its own status. */
  orders: OrderView[];
}

/** What someone holding an invite link may see before they sit down. */
export interface InviteView {
  host: string;
  city: City;
  restaurant: string | null;
  seats_taken: number;
}
