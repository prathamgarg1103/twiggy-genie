import type { PendingConfirmation } from "@/src/genie/confirm";
import type { GenieMessage } from "@/src/genie/types";
import type { TableView } from "@/src/http/views";
import type { CartView, OrderView } from "@/src/mcp/schemas";
import type { PersonInput } from "@/src/services/table";
import type { User } from "@/src/services/users";

/** What each part of the screen receives. These parts only draw; the state lives in components/cafe.tsx. */

export type Me = Pick<User, "name" | "email" | "diet" | "allergens" | "city" | "address" | "budget">;
export type CartItem = CartView["items"][number];

export interface ChatProps {
  me: Me;
  table: TableView;
  messages: GenieMessage[];
  /** "submitted" until the first words arrive, "streaming" while they do, then "ready". */
  status: "submitted" | "streaming" | "ready" | "error";
  /** A sentence to show the user, or null. */
  error: string | null;
  /** The preview a yes would place right now, or null. Only that preview may offer "Place order". */
  pending: PendingConfirmation | null;
  /** The newest orders, updated live. Each order card shows the one with its id. */
  orders: OrderView[];
  /** Sends a message exactly as if the user had typed it. */
  onSend(text: string): void;
  /** Cancels without asking the model, so it also works when the model does not. */
  onCancel(orderId: string): Promise<void>;
  /** Forgets the conversation. The cart stays. */
  onClear(): Promise<void>;
}

export interface TableSideProps {
  me: Me;
  table: TableView;
  pending: PendingConfirmation | null;
  order: OrderView | null;
  /** True while Genie is replying, so buttons that send a message wait. */
  busy: boolean;
  onSend(text: string): void;
  /** Sets a dish's quantity by hand, without Genie. 0 removes it. */
  onQuantity(item: CartItem, quantity: number): Promise<void>;
  /** Opens a shared table. Afterwards table.invite_code is set and the link can be shown. */
  onInvite(): Promise<void>;
  /** The host seats somebody who will not use the link, chooses for them and pays for them. */
  onSeat(person: PersonInput): Promise<void>;
  /** A guest leaves. For the host, it closes the table for everyone. */
  onLeave(): Promise<void>;
  /** The host frees one friend's seat. */
  onRemoveGuest(name: string): Promise<void>;
}
