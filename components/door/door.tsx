"use client";

import { useState, type FormEvent } from "react";
import { guestBody, signupBody } from "@/src/http/schemas";
import { api } from "../api";
import { GenieMark, Wordmark } from "../brand/genie";
import { Button } from "../ui";
import css from "./door.module.css";
import { RulesBoard, TextField } from "./rules-board";
import { SameDish } from "./same-dish";
import { EMPTY, explain, useRulesForm } from "./use-rules-form";

type Way = "guest" | "signup" | "login";

/** The first screen when signed out: write your rules, take a seat. */
export function Door({ onSeated }: { onSeated(): void }) {
  const [way, setWay] = useState<Way>("guest");
  const { draft, change, errors, failure, busy, submit } = useRulesForm(EMPTY);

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
          <h1>You write the rules.</h1>
          <p>
            Order food by chatting. Code checks every dish against your diet and allergies before it can reach your
            plate, and nothing is ordered until you say yes.
          </p>
        </div>

        <div className={css.entry}>
          {way === "login" ? (
            <LogIn onSeated={onSeated} />
          ) : (
            <form
              noValidate
              onSubmit={(event) =>
                way === "signup"
                  ? submit(event, signupBody, async (input) => {
                      await api.signUp(input);
                      onSeated();
                    })
                  : submit(event, guestBody, async (input) => {
                      await api.sitDown(input);
                      onSeated();
                    })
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
          <p>Also works from Claude, Cursor or any MCP client, with the same rules.</p>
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
