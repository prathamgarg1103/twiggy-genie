import type { ComponentProps } from "react";
import type { Allergen, Diet, VegType } from "@/src/domain/rules";
import css from "./ui.module.css";

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

/** `look="main"` is for the single most important action on a screen. */
export function Button({
  look = "plain",
  className = "",
  ...props
}: ComponentProps<"button"> & { look?: "main" | "plain" | "quiet" }) {
  return <button type="button" className={`${css.button} ${css[look]} ${className}`} {...props} />;
}

const VEG_LABEL: Record<VegType, string> = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" };

/** The mark printed on Indian food packets: a green dot for veg, a brown triangle for non-veg. */
export function VegMark({ type }: { type: VegType }) {
  const color = `var(--${type})`;
  return (
    <svg className={css.vegMark} viewBox="0 0 16 16" role="img" aria-label={VEG_LABEL[type]}>
      <rect x="1" y="1" width="14" height="14" rx="1.5" fill="#fff" stroke={color} strokeWidth="1.8" />
      {type === "nonveg" ? <path d="M8 3.8 12.2 11.6H3.8Z" fill={color} /> : <circle cx="8" cy="8" r="3.6" fill={color} />}
    </svg>
  );
}

export const DIET_LABEL: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Eats everything",
};
export const ALLERGEN_LABEL: Record<Allergen, string> = {
  dairy: "dairy",
  gluten: "gluten",
  soy: "soy",
  peanut: "peanut",
  tree_nut: "tree nuts",
  egg: "egg",
  fish: "fish",
  shellfish: "shellfish",
};

/** One person's rules, as small enamel tags. */
export function RuleTags({ diet, allergens }: { diet: Diet; allergens: Allergen[] }) {
  return (
    <ul className={css.rules}>
      <li className={css.rule}>{DIET_LABEL[diet]}</li>
      {allergens.map((a) => (
        <li key={a} className={css.rule}>
          No {ALLERGEN_LABEL[a]}
        </li>
      ))}
    </ul>
  );
}
