import { dishViolations, type DishFacts, type Eater } from "@/src/domain/rules";
import { FoodArt } from "../food/food";
import { RuleTags } from "../ui";
import css from "./door.module.css";

/** A real dish from the menu, and three people with different rules. */
const DISH: DishFacts = { name: "Vada Pav", veg_type: "veg", jain_friendly: false, allergens: ["gluten", "peanut"] };
const FRIENDS: Eater[] = [
  { name: "Kabir", diet: "nonveg", allergens: ["shellfish"] },
  { name: "Asha", diet: "veg", allergens: ["peanut"] },
  { name: "Meher", diet: "jain", allergens: [] },
];

/** The verdicts are not written here. They come from the check that every cart goes through. */
export function SameDish() {
  return (
    <figure className={css.sample}>
      <figcaption>One {DISH.name}, three friends, one table</figcaption>
      <div className={`cloth ${css.tablecloth}`}>
        <div className={css.plate}>
          <FoodArt name={DISH.name} size={104} />
        </div>
        <ul>
          {FRIENDS.map((friend) => {
            const refusal = dishViolations(DISH, friend)[0];
            return (
              <li key={friend.name} className={css.card}>
                <strong>{friend.name}</strong>
                <RuleTags diet={friend.diet} allergens={friend.allergens} />
                <span className={refusal ? css.stamp : css.served}>{refusal ? "Refused" : "Served"}</span>
                {refusal && <p>{refusal.message}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </figure>
  );
}
