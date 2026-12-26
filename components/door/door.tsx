"use client";

import { useRef, useState, type FormEvent } from "react";
import { guestBody, signupBody } from "@/src/http/schemas";
import { api } from "../api";
import { GenieMark, Wordmark } from "../brand/genie";
import { Button } from "../ui";
import css from "./door.module.css";
import { RulesBoard, TextField } from "./rules-board";
import { SameDish } from "./same-dish";
import { FIRST_WORDS, Tries } from "./tries";
import { EMPTY, explain, useRulesForm } from "./use-rules-form";

type Way = "guest" | "signup" | "login";

/** The first screen when signed out: write your rules and take a seat, or click an example and see it work. */
export function Door({ onSeated }: { onSeated(): void }) {
  const [way, setWay] = useState<Way>("guest");
  const { draft, change, errors, failure, busy, submit } = useRulesForm(EMPTY);
  const form = useRef<HTMLFormElement>(null);
  const firstWords = useRef("");

  function sitDown(event: FormEvent<HTMLFormElement>) {
    const says = firstWords.current;
    firstWords.current = "";
    // An example is one click, so it does not insist on a name. Everything else on the board counts.
    const instead = says && !draft.name.trim() ? { name: "Guest" } : {};
    return submit(
      event,
      guestBody,
      async (input) => {
        await api.sitDown(input);
        if (says) sessionStorage.setItem(FIRST_WORDS, says);
        onSeated();
      },
      instead,
    );
  }

  return (
    <div className={css.wall}>
      <header className={css.top}>
        <span className={css.brand}>
          <GenieMark size={44} />
          <Wordmark />
        </span>
        <Button look="quiet" onClick={() => setWay(way === "login" ? "guest" : "login")}>
          {way === "login" ? "Back" : "Log in"}
        </Button>
      </header>

      <main className={css.door}>
        <div className={css.pitch}>
          <h1>One order. Everyone’s rules.</h1>
          <p>
            Your mother is Jain, your son can’t have peanuts, and you just want dinner. Say it in one sentence. Code
            checks every dish against the rules of whoever eats it, and nothing is ordered until you say yes.
          </p>
          {way === "guest" && (
            <Tries
              disabled={busy}
              onTry={(says) => {
                firstWords.current = says;
                form.current!.requestSubmit();
              }}
            />
          )}
        </div>

        <div className={css.entry}>
          {way === "login" ? (
            <LogIn onSeated={onSeated} />
          ) : (
            <form
              ref={form}
              noValidate
              onSubmit={(event) =>
                way === "signup"
                  ? submit(event, signupBody, async (input) => {
                      await api.signUp(input);
                      onSeated();
                    })
                  : sitDown(event)
              }
            >
              <RulesBoard
                draft={draft}
                errors={errors}
                ask={way === "signup" ? ["city", "address", "email", "password"] : ["city"]}
                onChange={change}
              >
                {failure && (
                  <p className={css.error} role="alert">
                    {failure}
                  </p>
                )}
                <div className={css.actions}>
                  <Button type="submit" look="main" disabled={busy}>
                    {way === "signup" ? "Create account" : "Take a seat"}
                  </Button>
                  <Button look="quiet" onClick={() => setWay(way === "signup" ? "guest" : "signup")}>
                    {way === "signup" ? "Sit down without one" : "Create an account"}
                  </Button>
                </div>
              </RulesBoard>
            </form>
          )}
        </div>

        <div className={css.proof}>
          <SameDish />
          <p>Also works from Claude and Cursor over MCP, with the same rules.</p>
        </div>
      </main>
    </div>
  );
}

export function LogIn({ onSeated }: { onSeated(): void }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function logIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    try {
      await api.logIn(String(typed.get("email")), String(typed.get("password")));
      onSeated();
    } catch (error) {
      setFailure(explain(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`${css.board} ${css.login}`} onSubmit={logIn}>
      <div className={css.enamel}>
        <div className={css.lettering}>
          <h2>Welcome back.</h2>
          <p>Your rules are still on the wall.</p>
        </div>
        <div className={css.questions}>
          <TextField label="Email" name="email" type="email" autoComplete="email" required />
          <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
          {failure && (
            <p className={css.error} role="alert">
              {failure}
            </p>
          )}
          <div className={css.actions}>
            <Button type="submit" look="main" disabled={busy}>
              Log in
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
