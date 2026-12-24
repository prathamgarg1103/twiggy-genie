"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { pendingConfirmation } from "@/src/genie/confirm";
import type { GenieMessage } from "@/src/genie/types";
import type { TableView } from "@/src/http/views";
import type { OrderView } from "@/src/mcp/schemas";
import { api, ApiError } from "./api";
import { GenieMark, Wordmark } from "./brand/genie";
import css from "./cafe.module.css";
import { Chat } from "./chat/chat";
import type { CartItem, Me } from "./contract";
import { Connect } from "./door/connect";
import { Settings } from "./door/settings";
import { TableSide } from "./table/table-side";
import { RuleTags, rupees } from "./ui";

/** How often to look for changes made elsewhere: by friends at the table, or through Claude. */
const REFRESH_MS = 3000;

/** The server keeps the history, so the browser sends only the new words and which preview it is showing. */
const transport = new DefaultChatTransport<GenieMessage>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => {
    const part = messages.at(-1)?.parts[0];
    const seen = pendingConfirmation(messages.slice(0, -1))?.id ?? null;
    return { body: { text: part?.type === "text" ? part.text : "", seen } };
  },
});

/** Errors before the reply starts arrive as our API's JSON. Later ones arrive as plain text. */
function explain(error: Error): string {
  if (error instanceof TypeError) return "Could not reach Twiggy. Check your connection and send it again.";
  try {
    return JSON.parse(error.message).error.message;
  } catch {
    return error.message;
  }
}

/** The signed-in app. It holds the live state and hands it to the chat and the table, which only draw. */
export function Cafe(initial: { me: Me; table: TableView; messages: GenieMessage[] }) {
  const router = useRouter();
  const [me, setMe] = useState(initial.me);
  const [table, setTable] = useState(initial.table);
  const [offline, setOffline] = useState(false);
  const [side, setSide] = useState<"chat" | "table">("chat");
  const [dialog, setDialog] = useState<"settings" | "connect" | null>(null);
  const chat = useChat<GenieMessage>({ messages: initial.messages, transport });
  const busy = chat.status === "submitted" || chat.status === "streaming";

  // Answers can arrive out of order. Only the newest request may change the screen.
  const newest = useRef(0);
  const load = useCallback(
    async (request: () => Promise<TableView>) => {
      const mine = ++newest.current;
      const view = await request();
      if (mine === newest.current) setTable(view);
    },
    [],
  );
  const refresh = useCallback(async () => {
    try {
      await load(api.table);
      setOffline(false);
    } catch (error) {
      if (error instanceof ApiError && error.code === "UNAUTHENTICATED") router.refresh();
      else setOffline(true);
    }
  }, [load, router]);

  // Genie's tools change the cart while it talks, so look again after each finished call.
  const finishedCalls = chat.messages.at(-1)?.parts.filter((part) => "output" in part && part.output).length;
  useEffect(() => void refresh(), [refresh, finishedCalls, busy]);
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // The kitchen pushes each change of status.
  const moving = table.order && !["DELIVERED", "CANCELLED"].includes(table.order.status) ? table.order.order_id : null;
  useEffect(() => {
    if (!moving) return;
    const events = new EventSource(`/api/orders/${moving}/events`);
    events.onmessage = (event) => setTable((now) => ({ ...now, order: JSON.parse(event.data) as OrderView }));
    return () => events.close();
  }, [moving]);

  // A preview is worth a "Place order" button only while it still matches the bill.
  const preview = busy ? null : pendingConfirmation(chat.messages);
  const pending = preview?.total === table.cart.total ? preview : null;

  const seat = table.seats.find((s) => s.is_you)!;
  const myself: Me = { ...me, diet: seat.diet, allergens: seat.allergens };
  const send = (text: string) => {
    setSide("chat");
    chat.sendMessage({ text });
  };

  return (
    <div className={css.cafe} data-side={side}>
      <header className={css.wall}>
        <h1 className={css.brand}>
          <GenieMark size={38} busy={busy} />
          <Wordmark />
        </h1>
        <div className={css.rules}>
          <RuleTags diet={seat.diet} allergens={seat.allergens} />
          {me.budget !== null && <span>up to {rupees(me.budget)}</span>}
        </div>
        <nav className={css.actions} aria-label="Account">
          <button type="button" className={css.connect} onClick={() => setDialog("connect")}>
            Connect Claude
          </button>
          <button type="button" onClick={() => setDialog("settings")}>
            {me.name}
          </button>
        </nav>
        <div className={css.sides} role="group" aria-label="Show">
          <button type="button" aria-pressed={side === "chat"} onClick={() => setSide("chat")}>
            Chat
          </button>
          <button type="button" aria-pressed={side === "table"} onClick={() => setSide("table")}>
            Table {table.cart.total > 0 && rupees(table.cart.total)}
          </button>
        </div>
        {offline && (
          <p className={css.offline} role="status">
            Can’t reach the cafe. Trying again.
          </p>
        )}
      </header>

      <main className={css.floor}>
        <section className={css.chat} aria-label="Chat with Genie">
          <Chat
            me={myself}
            table={table}
            messages={chat.messages}
            status={chat.status}
            error={chat.error ? explain(chat.error) : null}
            pending={pending}
            order={table.order}
            onSend={send}
            onStop={chat.stop}
            onClear={async () => {
              await api.clearChat();
              chat.setMessages([]);
            }}
          />
        </section>
        <section className={css.table} aria-label="Your table">
          <TableSide
            me={myself}
            table={table}
            pending={pending}
            order={table.order}
            busy={busy}
            onSend={send}
            onQuantity={async (item: CartItem, quantity) => {
              const isMine = item.for === undefined || item.for === seat.name;
              await api.setQuantity(item.dish_id, quantity, isMine ? undefined : item.for);
              await refresh();
            }}
            onInvite={() => load(api.openTable)}
            onLeave={() => load(api.leaveTable)}
          />
        </section>
      </main>

      {dialog === "settings" && (
        <Settings
          me={myself}
          onSaved={(saved) => {
            setMe(saved);
            setDialog(null);
            void refresh();
          }}
          onLogOut={() => router.refresh()}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "connect" && <Connect onClose={() => setDialog(null)} />}
    </div>
  );
}
