import { isRefusal, type GenieMessage, type TurnStats } from "@/src/genie/types";
import { GenieMark } from "../brand/genie";
import { Button } from "../ui";
import css from "./chat.module.css";
import { OrderCard, OrderTicket, SecondQuestion, type OrderContext } from "./order";
import { breaksARule, RefusalStamp } from "./stamp";
import { RichText } from "./text";
import { KitchenTicket } from "./ticket";
import { isToolPart, type ToolPart } from "./trace";

/** Everything Genie said and did in one turn: the trace first, then refusals, then words and order tickets. */
export function Reply(props: { message: GenieMessage; isLast: boolean; context: OrderContext }) {
  const { message, isLast, context } = props;
  const calls = message.parts.filter(isToolPart);
  const working = isLast && context.busy;
  const speaks = message.parts.findIndex((part) => (part.type === "text" && part.text !== "") || part.type === "tool-ask_user");
  return (
    <article className={css.reply} aria-label="Genie">
      {calls.length > 0 && <KitchenTicket calls={calls} />}
      {calls.map((part) => (
        <Refused key={part.toolCallId} part={part} />
      ))}
      {message.parts.map((part, i) => (
        <div key={i} className={css.part}>
          {i === speaks && <Mark busy={working} />}
          <Part part={part} isLast={isLast} context={context} />
        </div>
      ))}
      {working && speaks === -1 && <Working />}
      {message.metadata && <Footnote stats={message.metadata} calls={calls} />}
    </article>
  );
}

function Mark({ busy }: { busy: boolean }) {
  return (
    <span className={css.mark}>
      <GenieMark size={30} busy={busy} />
    </span>
  );
}

export function Working() {
  return (
    <p className={`${css.part} ${css.working}`}>
      <Mark busy />
      Genie is on it
    </p>
  );
}

function Refused({ part }: { part: ToolPart }) {
  // A call the model got wrong is marked in the ticket. It then tries again by itself, so there is nothing to tell the user.
  if (part.state !== "output-available" || !isRefusal(part.output)) return null;
  if (breaksARule(part.output)) return <RefusalStamp refusal={part.output} />;
  return <p className={css.refused}>{part.output.error.message}</p>;
}

function Part(props: { part: GenieMessage["parts"][number]; isLast: boolean; context: OrderContext }) {
  const { part, isLast, context } = props;
  if (part.type === "text") return <RichText text={part.text} />;
  // A question's input arrives in pieces. Its options are buttons only once all of them are here.
  if (part.type === "tool-ask_user" && (part.state === "input-available" || part.state === "output-available")) {
    return <Question {...part.input} open={isLast} context={context} />;
  }
  if (part.type === "tool-preview_order" && part.state === "output-available" && !isRefusal(part.output)) {
    return <OrderTicket preview={part.output} context={context} />;
  }
  if (part.type === "tool-place_order" && part.state === "output-available" && !isRefusal(part.output)) {
    return part.output.status === "PLACED" ? (
      <OrderCard placed={part.output.order} context={context} />
    ) : (
      <SecondQuestion result={part.output} context={context} />
    );
  }
  return null;
}

function Question(props: { question: string; options: string[]; open: boolean; context: OrderContext }) {
  const { question, options, open, context } = props;
  return (
    <>
      <RichText text={question} />
      <ul className={css.options} data-open={open}>
        {options.map((option) => (
          <li key={option}>
            {open ? (
              <Button disabled={context.busy} onClick={() => context.onSend(option)}>
                {option}
              </Button>
            ) : (
              option
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Footnote({ stats, calls }: { stats: TurnStats; calls: ToolPart[] }) {
  if (stats.model === null) {
    const placed = calls.some(
      (part) =>
        part.type === "tool-place_order" &&
        part.state === "output-available" &&
        !isRefusal(part.output) &&
        part.output.status === "PLACED",
    );
    return <p className={css.footnote}>{placed ? "Placed by code, not by the model" : "Answered by code"}</p>;
  }
  const tokens = (stats.input_tokens + stats.output_tokens).toLocaleString("en-IN");
  return (
    <p className={css.footnote}>
      {calls.length === 1 ? "1 tool call" : `${calls.length} tool calls`}, {(stats.ms / 1000).toFixed(1)} s, {tokens} tokens,{" "}
      {stats.model}
    </p>
  );
}

/** A reply as plain sentences, for screen readers and for reading aloud. */
export function plainText(message: GenieMessage): string {
  return message.parts
    .flatMap((part) => {
      if (part.type === "text") return [part.text.replaceAll("**", "")];
      if (part.type === "tool-ask_user" && part.state === "output-available") {
        return [part.input.question, part.input.options.join(", ")];
      }
      return [];
    })
    .join("\n");
}
