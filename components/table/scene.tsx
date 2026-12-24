import { FoodArt } from "@/components/food/food";
import { RuleTags, rupees } from "@/components/ui";
import type { Seat } from "@/src/http/views";
import { breaksRule, eaterOf, EVERYONE, keyOf, useArrivals, type Dish } from "./dishes";
import { CuttingChai, ServingDish, SteelPlate } from "./drawings";
import css from "./scene.module.css";

/** Past four drawings a plate becomes a heap, so the rest are counted. */
const MAX_DRAWN = 4;

/** The plates and the dish in the middle. scene.module.css decides who sits where for 1 to 6 people. */
export function Scene({
  seats,
  dishes,
  problems,
  emptyPlate,
}: {
  seats: Seat[];
  dishes: Dish[];
  problems: string[];
  /** One quiet line on your own plate while there is nothing on it. */
  emptyPlate: string;
}) {
  const you = seats.find((seat) => seat.is_you)!;
  const others = seats.filter((seat) => !seat.is_you);
  const arrivals = useArrivals(dishes.map((dish) => keyOf(dish, you)));

  const drawings = (eater: string) =>
    dishes
      .filter((dish) => eaterOf(dish, you) === eater)
      .map((dish) => {
        const key = keyOf(dish, you);
        return { ...dish, key, isNew: arrivals.includes(key), broken: breaksRule(dish, problems) };
      });

  return (
    <div className={css.scene}>
      <div className={css.seats} data-seats={seats.length}>
        {others.map((seat, i) => (
          <section key={seat.name} className={css.seat} data-spot={i + 1} aria-label={`${seat.name}’s plate`}>
            <div className={css.plate}>
              <SteelPlate />
              <Food dishes={drawings(seat.name)} />
            </div>
            <NameCard seat={seat} showAmount={seat.amount > 0} />
          </section>
        ))}

        {others.length > 0 && (
          <section className={css.middle} aria-label="Dishes for everyone">
            <div className={css.serving}>
              <ServingDish />
              <Food dishes={drawings(EVERYONE)} wide />
              {drawings(EVERYONE).length === 0 && <p className={css.hint}>Dishes to share go here</p>}
            </div>
          </section>
        )}

        <section className={css.seat} data-spot="you" aria-label="Your plate">
          <div className={css.plate}>
            <SteelPlate />
            <Food dishes={drawings(you.name)} />
            {drawings(you.name).length === 0 && <p className={css.hint}>{emptyPlate}</p>}
            {others.length === 0 && (
              <div className={css.chai}>
                <CuttingChai />
              </div>
            )}
          </div>
          <NameCard seat={you} showAmount={others.length > 0 && you.amount > 0} />
        </section>
      </div>
    </div>
  );
}

function NameCard({ seat, showAmount }: { seat: Seat; showAmount: boolean }) {
  return (
    <div className={css.card}>
      <p className={css.who}>
        <span className={css.name}>{seat.is_you ? "You" : seat.name}</span>
        {showAmount && <span className={css.amount}>{rupees(seat.amount)}</span>}
      </p>
      <RuleTags diet={seat.diet} allergens={seat.allergens} />
    </div>
  );
}

type Drawing = Dish & { key: string; isNew: boolean; broken: boolean };

/** The drawings on one plate. data-count picks an arrangement by hand in the CSS, so a full plate never looks like a grid. */
function Food({ dishes, wide = false }: { dishes: Drawing[]; wide?: boolean }) {
  const drawn = dishes.slice(0, MAX_DRAWN);
  const more = dishes.length - drawn.length;
  return (
    <ul className={wide ? css.foodWide : css.food} data-count={drawn.length}>
      {drawn.map((dish) => (
        <li key={dish.key} className={dish.isNew ? css.landing : undefined}>
          <FoodArt name={dish.name} />
          {dish.quantity > 1 && <span className={css.times}>×{dish.quantity}</span>}
          {dish.broken && <strong className={css.broken}>Breaks a rule</strong>}
        </li>
      ))}
      {more > 0 && <li className={css.more}>+{more} more</li>}
    </ul>
  );
}
