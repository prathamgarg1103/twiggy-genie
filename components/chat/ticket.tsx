import { useState } from "react";
import { isRefusal, type GenieTools } from "@/src/genie/types";
import { rupees, VegMark } from "../ui";
import css from "./ticket.module.css";
import { describe, describeGroup, groupCalls, outcomeOf, toolName, type Outcome, type ToolPart } from "./trace";

/** The kitchen ticket: every tool call of one reply, in order. Each line opens to show what went in and out. */
export function KitchenTicket({ calls }: { calls: ToolPart[] }) {
  return (
    <section className={css.ticket} aria-label="What Genie did">
      <p className={css.title}>Kitchen ticket</p>
      <ol>
        {groupCalls(calls).map((group) => (
          <TicketLine key={group[0]!.toolCallId} group={group} />
        ))}
      </ol>
    </section>
  );
}

const OUTCOME: Record<Outcome, string> = { running: "running", done: "done", refused: "refused", failed: "failed" };

function TicketLine({ group }: { group: ToolPart[] }) {
  const [open, setOpen] = useState(false);
  const outcome = outcomeOf(group[0]!);
  const { text, result } = describeGroup(group);
  return (
    <li className={css.line} data-outcome={outcome}>
      <button type="button" aria-expanded={open} disabled={outcome === "running"} onClick={() => setOpen(!open)}>
        <Tick outcome={outcome} />
        <span className={css.what}>
          {text} <code>{toolName(group[0]!)}</code>
        </span>
        <span className={css.result}>{outcome === "done" ? result : OUTCOME[outcome]}</span>
      </button>
      {open && (
        <div className={css.opened}>
          {group.map((part) => (
            <CallDetails key={part.toolCallId} part={part} titled={group.length > 1} />
          ))}
        </div>
      )}
    </li>
  );
}

function Tick({ outcome }: { outcome: Outcome }) {
  return (
    <svg className={css.tick} viewBox="0 0 16 16" aria-hidden="true">
      {outcome === "running" && <rect x="2.5" y="2.5" width="11" height="11" />}
      {outcome === "done" && <path d="m2 8.5 4 4 8-10" />}
      {(outcome === "refused" || outcome === "failed") && <path d="m3 3 10 10M13 3 3 13" />}
    </svg>
  );
}

function CallDetails({ part, titled }: { part: ToolPart; titled: boolean }) {
  const [raw, setRaw] = useState(false);
  const output = part.state === "output-available" ? part.output : null;
  return (
    <div className={css.call}>
      {titled && <p>{describe(part).text}</p>}
      {part.state === "output-error" && <p>{part.errorText}</p>}
      {output && isRefusal(output) && <p>{output.error.message}</p>}
      <Readable part={part} />
      <button type="button" className={css.raw} aria-expanded={raw} onClick={() => setRaw(!raw)}>
        {raw ? "Hide raw" : "Raw"}
      </button>
      {raw && <pre tabIndex={0}>{JSON.stringify({ input: part.input, output: output ?? part.errorText }, null, 2)}</pre>}
    </div>
  );
}

/** Searches and menus as a short list. The other tools are already clear from their one line. */
function Readable({ part }: { part: ToolPart }) {
  if (part.state !== "output-available" || isRefusal(part.output)) return null;
  switch (part.type) {
    case "tool-search_restaurants":
      if (part.output.note) return <p>{part.output.note}</p>;
      return part.output.restaurants.map((place) => (
        <div key={place.restaurant_id}>
          <p className={css.place}>
            {place.name}, {place.cuisine}, rated {place.rating}
          </p>
          <Dishes dishes={place.matching_dishes} hidden={place.total_matching_dishes - place.matching_dishes.length} />
        </div>
      ));
    case "tool-get_menu": {
      const allowed = part.output.dishes.filter((dish) => dish.allowed_for_user);
      const blocked = part.output.dishes.length - allowed.length;
      return (
        <>
          <Dishes dishes={allowed.slice(0, 8)} hidden={Math.max(0, allowed.length - 8)} />
          {blocked > 0 && <p>{blocked} left out by the rules</p>}
        </>
      );
    }
    case "tool-find_restaurants_for_table":
      if (part.output.note) return <p>{part.output.note}</p>;
      return part.output.restaurants.map((place) => (
        <div key={place.restaurant_id}>
          <p className={css.place}>
            {place.name}, {place.cuisine}, rated {place.rating}
          </p>
          <ul>
            {place.options.map((person) => (
              <li key={person.name}>
                {person.name} can eat {person.dishes} dishes
              </li>
            ))}
          </ul>
        </div>
      ));
    default:
      return null;
  }
}

type FoundDish = Exclude<GenieTools["search_restaurants"]["output"], { error: unknown }>["restaurants"][number]["matching_dishes"][number];

function Dishes({ dishes, hidden }: { dishes: FoundDish[]; hidden: number }) {
  return (
    <ul>
      {dishes.map((dish) => (
        <li key={dish.dish_id} className={css.dish}>
          <VegMark type={dish.veg_type} />
          <span>{dish.name}</span>
          <span>rated {dish.rating}</span>
          <span>{rupees(dish.price)}</span>
        </li>
      ))}
      {hidden > 0 && <li>and {hidden} more</li>}
    </ul>
  );
}
