"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatProps } from "../contract";
import { explain } from "../table/dishes";
import { Button } from "../ui";
import css from "./chat.module.css";
import { Composer } from "./composer";
import { Empty } from "./empty";
import { hourInIndia } from "./ideas";
import type { OrderContext } from "./order";
import { plainText, Reply, Working } from "./reply";
import { speak, useSaved, type SpeechLang } from "./voice";

/** This close to the end still counts as reading the newest words. */
const NEAR_END_PX = 60;

export function Chat(props: ChatProps) {
  const { me, table, messages, status, error, pending, orders, onSend, onCancel, onClear } = props;
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const finished = !busy && last?.role === "assistant" ? plainText(last) : "";
  const [lang, setLang] = useSaved<SpeechLang>("genie-speech-lang", "en-IN");
  const [aloud, setAloud] = useSaved<"on" | "off">("genie-read-aloud", "off");

  // Follow the conversation, unless the user has scrolled up to read something.
  const scroller = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const toEnd = () => scroller.current!.scrollTo({ top: scroller.current!.scrollHeight });
  useLayoutEffect(() => {
    if (following) toEnd();
  }); // After every change, because an order card also grows when its status arrives.

  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && finished !== "" && aloud === "on") speak(finished);
    wasBusy.current = busy;
  }, [busy, finished, aloud]);

  const send = (text: string) => {
    setFollowing(true);
    onSend(text);
  };
  const context: OrderContext = { table, messages, pending, orders, busy, onSend: send, onCancel };

  return (
    <div className={css.chat}>
      <div
        ref={scroller}
        className={css.scroller}
        onScroll={({ currentTarget: at }) =>
          setFollowing(at.scrollHeight - at.scrollTop - at.clientHeight < NEAR_END_PX)
        }
      >
        <div className={css.messages}>
          {messages.length === 0 && <Empty me={me} table={table} hour={hourInIndia()} onSend={send} />}
          {messages.map((message) =>
            message.role === "user" ? (
              <p key={message.id} className={css.mine}>
                <span className="visually-hidden">You: </span>
                {message.parts.map((part) => (part.type === "text" ? part.text : ""))}
              </p>
            ) : (
              <Reply key={message.id} message={message} isLast={message === last} context={context} />
            ),
          )}
          {busy && last?.role === "user" && <Working />}
        </div>
      </div>
      {/* Screen readers get a reply once, when it is complete. */}
      <p className="visually-hidden" aria-live="polite">
        {finished}
      </p>

      <div className={css.foot}>
        {!following && (
          <button type="button" className={css.latest} onClick={() => setFollowing(true)}>
            Latest
          </button>
        )}
        {error && (
          <p className={css.error} role="alert">
            {error}
          </p>
        )}
        <Composer busy={busy} lang={lang} onSend={send} />
        <div className={css.settings}>
          <div role="group" aria-label="Language you speak">
            <button type="button" aria-pressed={lang === "en-IN"} onClick={() => setLang("en-IN")}>
              English
            </button>
            <button type="button" lang="hi" aria-pressed={lang === "hi-IN"} onClick={() => setLang("hi-IN")}>
              हिन्दी
            </button>
          </div>
          <label>
            <input
              type="checkbox"
              checked={aloud === "on"}
              onChange={(event) => {
                setAloud(event.target.checked ? "on" : "off");
                speechSynthesis.cancel();
              }}
            />
            Read replies aloud
          </label>
          {messages.length > 0 && <NewChat busy={busy} onClear={onClear} />}
        </div>
      </div>
    </div>
  );
}

/** Asks once, in place, before the conversation is forgotten. */
function NewChat({ busy, onClear }: { busy: boolean; onClear(): Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (!asking) {
    return (
      <Button
        look="quiet"
        className={css.newChat}
        disabled={busy}
        onClick={() => {
          setFailure(null);
          setAsking(true);
        }}
      >
        New chat
      </Button>
    );
  }
  return (
    <div className={css.asking} role="group" aria-label="Start a new chat">
      <span role={failure ? "alert" : undefined}>{failure ?? "Forget this chat? Your cart stays."}</span>
      <Button look="quiet" disabled={busy} onClick={() => onClear().catch((error) => setFailure(explain(error)))}>
        Forget it
      </Button>
      <Button look="quiet" autoFocus onClick={() => setAsking(false)}>
        Keep it
      </Button>
    </div>
  );
}
