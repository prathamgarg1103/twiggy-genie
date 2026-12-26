import { useState, type FormEvent } from "react";
import type { z } from "zod";
import type { City } from "@/src/domain/geo";
import type { Allergen, Diet } from "@/src/domain/rules";
import { ApiError, type ProfileInput } from "../api";
import type { Me } from "../contract";

/** What is typed on the rules board. The budget stays text until it is sent. */
export interface Draft {
  name: string;
  diet: Diet;
  allergens: Allergen[];
  city: City;
  budget: string;
  address: string;
  email: string;
  password: string;
}
export type Field = keyof Draft;
export type FieldErrors = Partial<Record<Field, string>>;

/** Vegetarian to start with: whoever skips the question is refused too much, never too little. */
export const EMPTY: Draft = {
  name: "", diet: "veg", allergens: [], city: "Bengaluru", budget: "", address: "", email: "", password: "",
};

export const draftOf = (me: Me): Draft => ({
  ...EMPTY,
  name: me.name,
  diet: me.diet,
  allergens: me.allergens,
  city: me.city,
  address: me.address,
  budget: me.budget === null ? "" : String(me.budget),
});

/**
 * What to save: the rules as they are now, plus only what was changed on the board. The chat or another window may have
 * added an allergy after the board was opened. The board never showed it, so saving must not remove it.
 */
export function mergeRules(shown: ProfileInput, typed: ProfileInput, now: ProfileInput): ProfileInput {
  const pick = <T>(before: T, after: T, current: T) => (after === before ? current : after);
  const added = typed.allergens.filter((a) => !shown.allergens.includes(a));
  const removed = shown.allergens.filter((a) => !typed.allergens.includes(a));
  return {
    name: pick(shown.name, typed.name, now.name),
    diet: pick(shown.diet, typed.diet, now.diet),
    city: pick(shown.city, typed.city, now.city),
    address: pick(shown.address, typed.address, now.address),
    budget: pick(shown.budget, typed.budget, now.budget),
    allergens: [...now.allergens.filter((a) => !removed.includes(a)), ...added],
  };
}

const HELP: Record<Field, string> = {
  name: "Write a name in up to 24 letters or digits. Spaces, dots, hyphens and apostrophes are fine.",
  diet: "Pick what you eat.",
  allergens: "Pick from the list.",
  city: "Pick a city.",
  budget: "Write whole rupees, like 500, or leave it empty.",
  address: "Write the address, at least 5 letters.",
  email: "Write a full email address, like asha@example.com.",
  password: "Use at least 8 characters.",
};

/** The API's own words when it answered, and a plain sentence when it did not. */
export function explain(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  console.error(error);
  if (error instanceof TypeError) return "Could not reach Twiggy. Check your connection and try again.";
  return "Something broke on our side. Try again in a minute.";
}

export function useRulesForm(initial: Draft) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Checks the draft with the same schema as the API, then sends it. `instead` replaces what is on the board. */
  async function submit<T>(
    event: FormEvent<HTMLFormElement>, schema: z.ZodType<T>, send: (input: T) => Promise<void>, instead: Partial<Draft> = {},
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const show = (found: FieldErrors) => {
      setErrors(found);
      const first = form.elements.namedItem(Object.keys(found)[0] ?? "");
      if (first instanceof HTMLElement) first.focus();
    };
    setFailure(null);
    const budget = draft.budget.trim() === "" ? null : Number(draft.budget);
    const checked = schema.safeParse({ ...draft, ...instead, budget });
    if (!checked.success) {
      const fields = checked.error.issues.map((issue) => issue.path[0] as Field);
      return show(Object.fromEntries(fields.map((field) => [field, HELP[field]])));
    }
    setErrors({});
    setBusy(true);
    try {
      await send(checked.data);
    } catch (error) {
      if (error instanceof ApiError && error.code === "NAME_TAKEN") show({ name: error.message });
      else if (error instanceof ApiError && error.code === "EMAIL_TAKEN") show({ email: error.message });
      else setFailure(explain(error));
    } finally {
      setBusy(false);
    }
  }

  const change = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }));
  return { draft, change, errors, failure, busy, submit };
}
