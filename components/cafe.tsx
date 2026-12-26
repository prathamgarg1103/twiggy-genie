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
import { FIRST_WORDS } from "./door/tries";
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

/** After a reload, how often to look for the reply that was being written, and when to stop hoping. */
const LOOK_AGAIN_MS = 1500;
const GIVE_UP_MS = 60_000;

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
  const streaming = chat.status === "submitted" || chat.status === "streaming";
  // The page was reloaded while Genie was working: the question is saved, and the reply will be when it is done.
  const [lost, setLost] = useState(false);
  const waiting = !streaming && !chat.error && !lost && chat.messages.at(-1)?.role === "user";
  const busy = streaming || waiting;

  // Answers can arrive out of order. One that is older than what the screen shows is thrown away.
  // Waiting for the newest instead would show nothing at all when answers take longer than REFRESH_MS.
  const asked = useRef(0);
  const shown = useRef(0);
  const load = useCallback(
    async (request: () => Promise<TableView>) => {
      const mine = ++asked.current;
      const view = await request();
      if (mine < shown.current) return;
      shown.current = mine;
      setTable(view);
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

  const { setMessages, clearError } = chat;
  // The connection broke in the middle of a reply. The server still finishes and saves it, so drop the half
  // that arrived and wait for the whole, as after a reload.
  const cut = chat.error instanceof TypeError && chat.messages.at(-1)?.role === "assistant";
  useEffect(() => {
    if (!cut) return;
    setMessages((messages) => messages.slice(0, -1));
    clearError();
  }, [cut, setMessages, clearError]);
  useEffect(() => {
    if (!waiting) return;
    const since = Date.now();
    let over = false; // An answer that arrives after the reply was found must not wipe the next question.
    const timer = setInterval(async () => {
      try {
        const { messages } = await api.chat();
        if (over) return;
        if (messages.at(-1)?.role === "assistant") setMessages(messages);
        else if (Date.now() - since > GIVE_UP_MS) setLost(true);
      } catch {
        setOffline(true);
      }
    }, LOOK_AGAIN_MS);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, [waiting, setMessages]);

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
    events.onmessage = (event) => {
      const order = JSON.parse(event.data) as OrderView;
      setTable((now) => ({
        ...now,
        order,
        orders: now.orders.map((known) => (known.order_id === order.order_id ? order : known)),
      }));
    };
    return () => events.close();
  }, [moving]);

  // A preview is worth a "Place order" button only while it still matches a bill that can be ordered.
  const preview = busy || table.cart.problems.length > 0 ? null : pendingConfirmation(chat.messages);
  const pending = preview?.total === table.cart.total ? preview : null;

  const seat = table.seats.find((s) => s.is_you)!;
  const myself: Me = { ...me, diet: seat.diet, allergens: seat.allergens };
  const send = (text: string) => {
    setSide("chat");
    setLost(false);
    chat.sendMessage({ text });
  };
  // Somebody who clicked an example on the front page has just sat down. Now they say it.
  useEffect(() => {
    const says = sessionStorage.getItem(FIRST_WORDS);
    if (!says) return;
    sessionStorage.removeItem(FIRST_WORDS);
    send(says);
  }, []);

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
            status={waiting ? "submitted" : chat.status}
            error={chat.error ? explain(chat.error) : lost ? "That reply got lost. Please send it again." : null}
            pending={pending}
            orders={table.orders}
            onSend={send}
            onCancel={async (orderId) => {
              await api.cancelOrder(orderId);
              await refresh();
            }}
            onClear={async () => {
              await api.clearChat();
              chat.setMessages([]);
              chat.clearError();
              setLost(false);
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
            onSeat={(person) => load(() => api.seat(person))}
            onLeave={() => load(api.leaveTable)}
            onRemoveGuest={(name) => load(() => api.removeGuest(name))}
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
