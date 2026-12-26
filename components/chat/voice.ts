import { useEffect, useRef, useState } from "react";

/** Speech in and out, using what the browser already has. No audio passes through our server. */

export type SpeechLang = "en-IN" | "hi-IN";

/** TypeScript knows the events of the Web Speech API but not the recogniser itself. */
interface Recognizer {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognizerClass = new () => Recognizer;

function recognizerClass(): RecognizerClass | undefined {
  const w = window as { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function explain(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "The browser is not letting this page use the microphone. Allow it next to the address bar, then try again.";
    case "audio-capture":
      return "No microphone was found. Plug one in, or type instead.";
    case "no-speech":
      return "I did not hear anything. Tap the microphone and try again.";
    case "network":
      return "Your browser could not reach its speech service. Try again, or type instead.";
    case "language-not-supported":
      return "This browser cannot listen in that language. Try the other one, or type instead.";
    default:
      return `Listening stopped (${code}). Try again, or type instead.`;
  }
}

/** Listens for one sentence. `words` grows while the user talks; `onDone` gets them all when they stop. */
export function useDictation(onDone: (words: string) => void) {
  // Unknown until the page runs in a browser, so the server never guesses.
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [words, setWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognizer | null>(null);
  // The page can change while the user talks, so the newest version is called.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    setSupported(recognizerClass() !== undefined);
    return () => current.current?.abort();
  }, []);

  function start(lang: SpeechLang) {
    const Recognizer = recognizerClass()!;
    const recognizer = new Recognizer();
    let heard = "";
    let failed = false;
    recognizer.lang = lang;
    recognizer.interimResults = true;
    recognizer.onresult = (event) => {
      heard = Array.from(event.results, (result) => result[0]!.transcript).join("").trim();
      setWords(heard);
    };
    recognizer.onerror = (event) => {
      failed = true;
      // "aborted" is our own doing: the chat was closed.
      if (event.error !== "aborted") setError(explain(event.error));
    };
    recognizer.onend = () => {
      setListening(false);
      setWords("");
      if (heard !== "" && !failed) done.current(heard);
    };
    speechSynthesis.cancel(); // or the microphone would hear Genie
    setError(null);
    setListening(true);
    current.current = recognizer;
    recognizer.start();
  }

  return { supported, listening, words, error, start, stop: () => current.current?.stop() };
}

/** Reads a reply aloud, in a Hindi voice if it is written in Devanagari. */
export function speak(text: string) {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : "en-IN";
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

/** A choice the browser remembers. The server renders `initial`, then the saved value takes over. */
export function useSaved<T extends string>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const saved = localStorage.getItem(key);
    if (saved !== null) setValue(saved as T);
  }, [key]);
  return [
    value,
    (next) => {
      localStorage.setItem(key, next);
      setValue(next);
    },
  ];
}
