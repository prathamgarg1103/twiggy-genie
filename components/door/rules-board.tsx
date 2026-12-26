import { useId, type ComponentProps, type ReactNode } from "react";
import { CITY_NAMES } from "@/src/domain/geo";
import { ALLERGENS, DIETS, type Diet } from "@/src/domain/rules";
import { ALLERGEN_LABEL, DIET_LABEL } from "../ui";
import css from "./door.module.css";
import type { Draft, Field, FieldErrors } from "./use-rules-form";

const DIET_RULE: Record<Diet, string> = {
  veg: "Vegetarian only.",
  jain: "Jain only.",
  eggetarian: "Egg is fine. No meat.",
  nonveg: "Eats everything.",
};

export function TextField({
  label,
  hint,
  error,
  ...input
}: ComponentProps<"input"> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <div className={css.field}>
      <label htmlFor={id}>
        {label} {hint && <small>{hint}</small>}
      </label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={error && `${id}-error`} {...input} />
      {error && (
        <p id={`${id}-error`} className={css.error}>
          {error}
        </p>
      )}
    </div>
  );
}

/** The choices painted as rules, in the order they were asked. */
function Lettering({ draft, withCity, other }: { draft: Draft; withCity: boolean; other: boolean }) {
  const budget = Number(draft.budget);
  const name = draft.name.trim();
  return (
    <div className={css.lettering}>
      <h2>{name ? `${name}’s rules` : other ? "Their rules" : "Your rules"}</h2>
      <ul>
        <li>{DIET_RULE[draft.diet]}</li>
        {ALLERGENS.filter((a) => draft.allergens.includes(a)).map((a) => (
          <li key={a}>No {ALLERGEN_LABEL[a]}.</li>
        ))}
        {budget > 0 && <li>Ask me twice above ₹{budget.toLocaleString("en-IN")}.</li>}
        {withCity && <li>{draft.city} kitchens.</li>}
        <li>{other ? "Their food is on me." : "No order without my yes."}</li>
      </ul>
    </div>
  );
}

/**
 * The red enamel board. The left side repeats in paint what the right side asks,
 * so filling in the form and reading the promise are one thing.
 * `ask` lists the questions beyond name, diet, allergens and budget.
 * `other` is for somebody the host seats: the same questions about them, without a budget, because the host pays.
 */
export function RulesBoard({
  draft,
  errors,
  ask = [],
  other = false,
  onChange,
  children,
}: {
  draft: Draft;
  errors: FieldErrors;
  ask?: Extract<Field, "city" | "address" | "email" | "password">[];
  other?: boolean;
  onChange(part: Partial<Draft>): void;
  children: ReactNode;
}) {
  const id = useId();
  const text = (field: "name" | "budget" | "address" | "email" | "password") => ({
    name: field,
    value: draft[field],
    error: errors[field],
    onChange: (event: { target: HTMLInputElement }) => onChange({ [field]: event.target.value }),
  });

  return (
    <div className={css.board}>
      <div className={css.enamel}>
        <Lettering draft={draft} withCity={ask.includes("city")} other={other} />
        <div className={css.questions}>
          <TextField
            label={other ? "Who is it?" : "Your name"}
            hint={other ? "such as Mother" : undefined}
            autoComplete={other ? "off" : "given-name"}
            maxLength={24}
            {...text("name")}
          />

          <fieldset className={css.choices}>
            <legend>{other ? "They eat" : "I eat"}</legend>
            {DIETS.map((diet) => (
              <label key={diet}>
                <input type="radio" name="diet" checked={draft.diet === diet} onChange={() => onChange({ diet })} />
                {diet === "nonveg" ? "Everything" : DIET_LABEL[diet]}
              </label>
            ))}
          </fieldset>

          <fieldset className={css.choices}>
            <legend>{other ? "Keep away from them" : "Keep away from me"}</legend>
            {ALLERGENS.map((a) => (
              <label key={a}>
                <input
                  type="checkbox"
                  checked={draft.allergens.includes(a)}
                  onChange={(event) =>
                    onChange({
                      allergens: event.target.checked
                        ? [...draft.allergens, a]
                        : draft.allergens.filter((other) => other !== a),
                    })
                  }
                />
                {ALLERGEN_LABEL[a]}
              </label>
            ))}
          </fieldset>

          <div className={css.pair}>
            {ask.includes("city") && (
              <div className={css.field}>
                <label htmlFor={id}>City</label>
                <select
                  id={id}
                  value={draft.city}
                  onChange={(event) => onChange({ city: event.target.value as Draft["city"] })}
                >
                  {CITY_NAMES.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </div>
            )}
            {!other && (
              <TextField label="Budget" hint="₹, optional" inputMode="numeric" autoComplete="off" {...text("budget")} />
            )}
          </div>

          {ask.includes("address") && (
            <TextField label="Address" autoComplete="street-address" maxLength={300} {...text("address")} />
          )}
          {ask.includes("email") && <TextField label="Email" type="email" autoComplete="email" {...text("email")} />}
          {ask.includes("password") && (
            <TextField label="Password" hint="8 or more" type="password" autoComplete="new-password" {...text("password")} />
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
