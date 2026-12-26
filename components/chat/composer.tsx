import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import css from "./chat.module.css";
import { useDictation, type SpeechLang } from "./voice";

interface ComposerProps {
  busy: boolean;
  lang: SpeechLang;
  onSend(text: string): void;
}

export function Composer({ busy, lang, onSend }: ComposerProps) {
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useDictation((words) => {
    const all = `${text} ${words}`.trim();
    if (busy) setText(all); // Genie is already answering something else, so the words wait in the box.
    else send(all);
  });
  const shown = voice.listening ? `${text} ${voice.words}`.trimStart() : text;

  // The box grows with its text. CSS caps the height.
  useLayoutEffect(() => {
    const element = box.current!;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [shown]);

  function send(words: string) {
    if (busy || words.trim() === "") return;
    onSend(words.trim());
    setText("");
  }
  function onKeyDown(event: KeyboardEvent) {
    // While a Hindi keyboard is composing a word, Enter accepts the word and must not send.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!voice.listening) send(text);
  }

  return (
    <>
      <form
        className={css.composer}
        onSubmit={(event) => {
          event.preventDefault();
          send(text);
        }}
      >
        <textarea
          ref={box}
          rows={1}
          maxLength={500}
          aria-label="Message to Genie"
          placeholder={voice.listening ? "Listening" : "Ask for a dish"}
          value={shown}
          readOnly={voice.listening}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className={css.mic}
          aria-label={voice.listening ? "Stop listening and send" : "Speak"}
          aria-pressed={voice.listening}
          aria-describedby={voice.supported === false ? "no-speech" : undefined}
          disabled={!voice.supported || busy}
          onClick={() => (voice.listening ? voice.stop() : voice.start(lang))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
          </svg>
        </button>
        <button type="submit" className={css.send} disabled={busy || voice.listening || text.trim() === ""}>
          Send
        </button>
      </form>
      {voice.supported === false && (
        <p id="no-speech" className={css.hint}>
          This browser cannot listen. Chrome, Edge and Safari can.
        </p>
      )}
      {voice.error && (
        <p className={css.hint} role="alert">
          {voice.error}
        </p>
      )}
    </>
  );
}
