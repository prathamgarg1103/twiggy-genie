"use client";

import { useState } from "react";
import { profileBody } from "@/src/http/schemas";
import { api } from "../api";
import type { Me } from "../contract";
import { Button } from "../ui";
import { Dialog } from "./dialog";
import css from "./door.module.css";
import { RulesBoard } from "./rules-board";
import { draftOf, explain, useRulesForm } from "./use-rules-form";

export function Settings({
  me,
  onSaved,
  onLogOut,
  onClose,
}: {
  me: Me;
  onSaved(me: Me): void;
  onLogOut(): void;
  onClose(): void;
}) {
  const { draft, change, errors, failure, busy, submit } = useRulesForm(draftOf(me));
  const [logOutFailure, setLogOutFailure] = useState<string | null>(null);
  const problem = failure ?? logOutFailure;

  async function logOut() {
    try {
      await api.logOut();
      onLogOut();
    } catch (error) {
      setLogOutFailure(explain(error));
    }
  }

  return (
    <Dialog title="Change your rules" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) =>
          submit(event, profileBody, async (input) => {
            const { user } = await api.saveProfile(input);
            onSaved(user);
          })
        }
      >
        <RulesBoard draft={draft} errors={errors} ask={["city", "address"]} onChange={change}>
          <p>New rules apply at once, also to dishes already in your cart.</p>
          {problem && (
            <p className={css.error} role="alert">
              {problem}
            </p>
          )}
          <div className={css.actions}>
            <Button type="submit" look="main" disabled={busy}>
              Save rules
            </Button>
            <Button look="quiet" onClick={logOut}>
              Log out
            </Button>
          </div>
          {me.email === null && (
            <p>You sat down without an account. After you log out, this table cannot be opened again.</p>
          )}
        </RulesBoard>
      </form>
    </Dialog>
  );
}
