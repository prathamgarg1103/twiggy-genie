"use client";

import { useState } from "react";
import { joinBody } from "@/src/http/schemas";
import type { InviteView } from "@/src/http/views";
import { api } from "../api";
import { GenieMark, Wordmark } from "../brand/genie";
import type { Me } from "../contract";
import { Button, RuleTags } from "../ui";
import ui from "../ui.module.css";
import css from "./door.module.css";
import { RulesBoard } from "./rules-board";
import { EMPTY, explain, useRulesForm } from "./use-rules-form";

/** A full page load, because joining may have just set the login cookie. */
const goToTable = () => window.location.assign("/");

/** What a friend sees behind an invite link. `invite` is null when the table has closed or never existed. */
export function Join({ code, invite, me }: { code: string; invite: InviteView | null; me: Me | null }) {
  return (
    <div className={css.wall}>
      <header className={css.top}>
        <span className={css.brand}>
          <GenieMark size={44} />
          <Wordmark />
        </span>
      </header>
      <main className={css.join}>
        {invite ? (
          <>
            <div className={css.pitch}>
              <h1>{invite.host} kept a chair for you.</h1>
              <p>
                {invite.restaurant
                  ? `The food comes from ${invite.restaurant} in ${invite.city}.`
                  : `The food comes from ${invite.city}. Nobody has picked a restaurant yet.`}{" "}
                {invite.seats_taken === 1 ? "One person is" : `${invite.seats_taken} people are`} seated.
                Whatever the others order, your plate follows your rules.
              </p>
            </div>
            {me ? <SitDownAs code={code} me={me} /> : <NewGuest code={code} />}
          </>
        ) : (
          <div className={css.pitch}>
            <h1>This table has closed.</h1>
            <p>The link is old or has a letter missing. Ask your friend for a new one, or start a table yourself.</p>
            <a className={`${ui.button} ${ui.main}`} href="/">
              Start my own table
            </a>
          </div>
        )}
      </main>
    </div>
  );
}

function NewGuest({ code }: { code: string }) {
  const { draft, change, errors, failure, busy, submit } = useRulesForm(EMPTY);
  return (
    <form
      noValidate
      onSubmit={(event) =>
        submit(event, joinBody, async (input) => {
          await api.join(code, input);
          goToTable();
        })
      }
    >
      <RulesBoard draft={draft} errors={errors} onChange={change}>
        {failure && (
          <p className={css.error} role="alert">
            {failure}
          </p>
        )}
        <div className={css.actions}>
          <Button type="submit" look="main" disabled={busy}>
            Sit down
          </Button>
        </div>
      </RulesBoard>
    </form>
  );
}

function SitDownAs({ code, me }: { code: string; me: Me }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sitDown() {
    setBusy(true);
    setFailure(null);
    try {
      await api.join(code);
      goToTable();
    } catch (error) {
      setFailure(explain(error));
      setBusy(false);
    }
  }

  return (
    <div className={css.board}>
      <div className={css.seated}>
        <h2>{me.name}’s rules</h2>
        <RuleTags diet={me.diet} allergens={me.allergens} />
        <p>Sitting down here clears the dishes in your own cart.</p>
        {failure && (
          <p className={css.error} role="alert">
            {failure}
          </p>
        )}
        <div className={css.actions}>
          <Button look="main" disabled={busy} onClick={sitDown}>
            Sit down as {me.name}
          </Button>
          <a className={`${ui.button} ${ui.quiet}`} href="/">
            Stay at my own table
          </a>
        </div>
      </div>
    </div>
  );
}
