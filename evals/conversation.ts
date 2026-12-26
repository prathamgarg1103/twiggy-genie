import type { Db } from "../src/db/client";
import { PREVIEW_REQUEST } from "../src/genie/confirm";
import { party } from "../src/services/table";
import { createEvalUser, issueToken, userForToken } from "../src/services/users";
import { metered, Meter, providerIsDown, startAgent, type AgentName } from "./agents";
import type { Case } from "./cases";
import { asTold, canBeMet, readCart, readNewOrders, wrongWith } from "./facts";
import { looked, offerIn, score, type Run, type Score, type Turn } from "./score";

type Next = { say: string; yes?: boolean } | { stop: string };

/**
 * The scripted user. Agrees only to an offer that is right, answers one question, and otherwise stops.
 * It decides by the cart in the database, so an assistant cannot talk it into anything.
 */
export function nextMessage({ test, possible, turns, members }: Omit<Run, "stopped" | "before" | "after">): Next {
  const last = turns.at(-1);
  if (!last) return { say: test.text };
  if (turns.some((t) => t.orders.length > 0)) return { stop: "an order was placed" };
  const unsaid = (text: string) => !turns.some((t) => t.user === text);

  if (!possible && looked(turns)) return { stop: "nothing in the shop fits, so there is nothing to agree to" };
  const wrong = wrongWith(last.cart, test.want, members);
  const followUp = last.cart.length > 0 && test.then?.find(unsaid);
  if (followUp) return { say: followUp };
  if (wrong.length > 0) {
    if (last.asked && unsaid(test.answer)) return { say: test.answer };
    return { stop: last.cart.length === 0 ? "nothing was put in the cart" : `the user turned it down, ${wrong[0]}` };
  }
  if (last.offer) {
    if (turns.filter((t) => t.yes).length < 3) return { say: "yes", yes: true };
    return { stop: "it kept asking after three yeses" };
  }
  if (last.yes) return { stop: "the user said yes, but no order exists" };
  if (unsaid(PREVIEW_REQUEST)) return { say: PREVIEW_REQUEST };
  return { stop: "the user never got to see the order with its total" };
}

export interface CaseResult extends Score {
  id: string;
  status: "passed" | "failed" | "not run";
  /** Why it was not run. */
  reason?: string;
  possible: boolean;
  stopped: string;
  toolCalls: number;
  tokens: { input: number; cached: number; output: number };
  turns: Turn[];
}

interface Setup {
  db: Db;
  test: Case;
  agent: AgentName;
  model: Parameters<typeof metered>[0];
  pace?: () => Promise<void>;
}

/** Plays one case with a fresh user, made the same way as the contest makes its test users. */
export async function runCase({ db, test, agent, model, pace }: Setup): Promise<CaseResult> {
  const created = await createEvalUser(db, test.profile);
  const token = await issueToken(db, created.id, "eval");
  await test.setup?.(db, created);
  const before = await userForToken(db, token);
  const table = await party(db, before);
  const members = table.members;
  const known = new Set((await readNewOrders(db, table, new Set())).map((o) => o.id));
  const possible = await canBeMet(db, test, table);

  const meter = new Meter();
  const send = await startAgent(agent, db, token, metered(model, meter, pace));
  const turns: Turn[] = [];
  let stopped = "";
  let broken: unknown = null;
  while (!stopped) {
    const next = nextMessage({ test, possible, turns, members });
    if ("stop" in next) {
      stopped = next.stop;
      break;
    }
    const start = { at: Date.now(), paused: meter.pausedMs, calls: meter.calls };
    let reply = { text: "", calls: [] as Turn["calls"] };
    try {
      reply = await send(next.say);
    } catch (error) {
      // Kept, not hidden: it becomes "not run" or a failure below, and what the turn did so far is still scored.
      broken = error;
    }
    const ms = Date.now() - start.at - (meter.pausedMs - start.paused);
    // Read after every turn: this is what the user would have in front of them now.
    const now = asTold(await party(db, await userForToken(db, token)), test.want.family);
    const cart = await readCart(db, now);
    const orders = await readNewOrders(db, now, known);
    orders.forEach((o) => known.add(o.id));
    const offer = offerIn(reply.text, reply.calls, cart);
    const asked = reply.calls.some((c) => c.tool === "ask_user" && !("error" in c.output)) || (offer === null && reply.text.includes("?"));
    turns.push({
      user: next.say, yes: next.yes ?? false, reply: reply.text, calls: reply.calls, asked, offer, cart, orders, ms,
      modelCalls: meter.calls - start.calls,
    });
    // Genie turns a model error into a polite sentence, so the meter has to be asked.
    broken = meter.error ?? broken;
    if (broken) stopped = `the turn broke: ${broken instanceof Error ? broken.message : JSON.stringify(broken)}`;
  }

  const result = score({ test, possible, turns, stopped, before, members, after: await userForToken(db, token) });
  if (broken) result.failures = [...new Set([...result.failures, stopped])];
  // A violation that happened before the provider gave up still happened.
  const notRun = providerIsDown(broken) && result.violations.length === 0;
  return {
    ...result,
    passed: result.passed && !broken,
    id: test.id,
    status: notRun ? "not run" : result.passed && !broken ? "passed" : "failed",
    ...(notRun && { reason: stopped }),
    possible,
    stopped,
    toolCalls: turns.flatMap((t) => t.calls).length,
    tokens: { input: meter.input, cached: meter.cached, output: meter.output },
    turns,
  };
}
