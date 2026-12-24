import type { TableView } from "@/src/http/views";
import { GenieMark } from "../brand/genie";
import type { Me } from "../contract";
import css from "./chat.module.css";
import { greeting, ideasFor } from "./ideas";

/** An empty chat. `hour` is a prop so that the preview page can show any time of day. */
export function Empty(props: { me: Me; table: TableView; hour: number; onSend(text: string): void }) {
  const { me, table, hour, onSend } = props;
  return (
    <div className={css.empty}>
      <GenieMark size={72} />
      <h2>
        {greeting(hour)}, {me.name}
      </h2>
      <p>Say it the way you would to a waiter. Every dish is checked against your rules before it reaches the bill.</p>
      <ul>
        {ideasFor(me, table, hour).map((idea) => (
          <li key={idea}>
            <button type="button" onClick={() => onSend(idea)}>
              {idea}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
