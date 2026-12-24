import type { Refusal } from "@/src/genie/types";
import { FoodArt } from "../food/food";
import css from "./ticket.module.css";

export const breaksARule = ({ error }: Refusal) => error.code === "ALLERGEN_CONFLICT" || error.code === "DIET_CONFLICT";

/** The refusal names the dish and the rule in one sentence, written by dishViolations() in src/domain/rules.ts. */
function readMessage(message: string): { dish: string; ink: string } {
  const allergen = message.match(/^(.+) contains (.+), which /);
  if (allergen) return { dish: allergen[1]!, ink: `Contains ${allergen[2]}` };
  const diet = message.match(/^(.+) does not fit .+ (\w+) diet/);
  if (diet) return { dish: diet[1]!, ink: `Not ${diet[2]}` };
  return { dish: "Dish", ink: "Breaks a rule" };
}

/** The dish that code refused, whatever the model wanted. */
export function RefusalStamp({ refusal }: { refusal: Refusal }) {
  const { dish, ink } = readMessage(refusal.error.message);
  return (
    <div className={css.refusal}>
      <div className={css.refusedDish}>
        <FoodArt name={dish} size={76} />
      </div>
      <strong className={css.stamp}>{ink}</strong>
      <p>{refusal.error.message}</p>
    </div>
  );
}
