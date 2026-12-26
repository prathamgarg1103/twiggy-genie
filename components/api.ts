import type { InviteView, TableView } from "@/src/http/views";
import type { GenieMessage } from "@/src/genie/types";
import type { CartView, OrderView } from "@/src/mcp/schemas";
import type { City } from "@/src/domain/geo";
import type { Diet } from "@/src/domain/rules";
import type { PersonInput } from "@/src/services/table";
import type { Me } from "./contract";

/** An error the API explained. The message is written for people, so screens can show it as is. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new ApiError(json.error.code, json.error.message);
  return json as T;
}

export interface GuestInput {
  name: string;
  diet: Diet;
  allergens: string[];
  city: City;
  budget: number | null;
}
export type ProfileInput = GuestInput & { address: string };

export const api = {
  signUp: (input: ProfileInput & { email: string; password: string }) =>
    call<{ user: Me }>("POST", "/api/auth/signup", input),
  logIn: (email: string, password: string) => call<{ user: Me }>("POST", "/api/auth/login", { email, password }),
  logOut: () => call<null>("POST", "/api/auth/logout"),
  /** Starts without an account. The browser gets a session cookie like any other login. */
  sitDown: (input: GuestInput) => call<{ user: Me }>("POST", "/api/auth/guest", input),

  me: () => call<{ user: Me }>("GET", "/api/me"),
  saveProfile: (input: ProfileInput) => call<{ user: Me }>("PUT", "/api/me", input),
  /** A bearer token for Claude, Cursor or MCP Inspector. It is shown once and never again. */
  createMcpToken: () => call<{ token: string }>("POST", "/api/me/mcp-token"),
  revokeMcpTokens: () => call<null>("DELETE", "/api/me/mcp-token"),

  table: () => call<TableView>("GET", "/api/table"),
  openTable: () => call<TableView>("POST", "/api/table"),
  leaveTable: () => call<TableView>("DELETE", "/api/table"),
  seat: (person: PersonInput) => call<TableView>("POST", "/api/table/people", person),
  removeGuest: (name: string) => call<TableView>("POST", "/api/table/remove-guest", { name }),
  invite: (code: string) => call<InviteView>("GET", `/api/invites/${encodeURIComponent(code)}`),
  /** Someone already signed in joins as themselves and sends no body. A new guest sends who they are. */
  join: (code: string, guest?: Omit<GuestInput, "city">) =>
    call<TableView>("POST", `/api/invites/${encodeURIComponent(code)}`, guest ?? {}),

  setQuantity: (dish_id: string, quantity: number, for_guest?: string) =>
    call<CartView>("PATCH", "/api/cart", { dish_id, quantity, for_guest }),
  cancelOrder: (id: string) => call<OrderView>("POST", `/api/orders/${encodeURIComponent(id)}/cancel`),
  chat: () => call<{ messages: GenieMessage[] }>("GET", "/api/chat"),
  clearChat: () => call<null>("DELETE", "/api/chat"),
};
