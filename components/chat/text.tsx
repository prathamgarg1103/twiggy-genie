import { Fragment, type ReactNode } from "react";
import css from "./chat.module.css";

/**
 * Draws the little Markdown Genie uses: **bold**, line breaks, "- " and "1. " lists.
 * It only ever builds React elements, so a dish name with HTML in it stays plain text.
 */

/** Every second piece between ** marks is bold. A bold word that is still arriving has no closing mark yet. */
function bold(line: string): ReactNode {
  const pieces = line.replace(/(?<!\*)\*$/, "").split("**");
  return pieces.map((piece, i) => (i % 2 === 1 ? <strong key={i}>{piece}</strong> : piece));
}

type Kind = "text" | "dash" | "number";
interface Block {
  kind: Kind;
  /** The first number of a numbered list, so a list that continues after a gap keeps counting. */
  start: number;
  lines: string[];
}

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let gap = true;
  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      gap = true;
      continue;
    }
    const dash = line.match(/^\s*-(?:\s+(.*))?$/);
    const number = line.match(/^\s*(\d+)\.(?:\s+(.*))?$/);
    const kind: Kind = dash ? "dash" : number ? "number" : "text";
    const words = dash ? (dash[1] ?? "") : number ? (number[2] ?? "") : line;
    const last = blocks.at(-1);
    if (last && !gap && last.kind === kind) last.lines.push(words);
    else blocks.push({ kind, start: number ? Number(number[1]) : 1, lines: [words] });
    gap = false;
  }
  return blocks;
}

export function RichText({ text }: { text: string }) {
  return (
    <div className={css.words}>
      {toBlocks(text).map(({ kind, start, lines }, i) => {
        if (kind === "text") {
          return (
            <p key={i}>
              {lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {bold(line)}
                </Fragment>
              ))}
            </p>
          );
        }
        const items = lines.map((line, j) => <li key={j}>{bold(line)}</li>);
        return kind === "dash" ? (
          <ul key={i}>{items}</ul>
        ) : (
          <ol key={i} start={start}>
            {items}
          </ol>
        );
      })}
    </div>
  );
}
