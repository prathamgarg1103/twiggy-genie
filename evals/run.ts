import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { pgliteDb } from "../src/db/client";
import { seed } from "../src/db/seed";
import { genieModel, requireKey } from "../src/genie/model";
import { pacer, type AgentName } from "./agents";
import { allCases } from "./cases";
import { runCase, type CaseResult } from "./conversation";
import { summary } from "./report";

const HELP = `npm run eval -- [options]
  --agent genie|plain   genie is the real chat. plain gives a model every MCP tool and no prompt of ours.
  --only D01,X          only cases whose id starts with one of these
  --rpm 10              at most this many model calls per minute, for the free tier
  --concurrency 2       cases at the same time, 1 by default`;

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    agent: { type: "string", default: "genie" },
    only: { type: "string", default: "" },
    rpm: { type: "string" },
    concurrency: { type: "string", default: "1" },
    help: { type: "boolean", default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (values.agent !== "genie" && values.agent !== "plain") stop(`--agent must be genie or plain, not "${values.agent}".`);
const agent: AgentName = values.agent;
const rpm = values.rpm === undefined ? undefined : Number(values.rpm);
if (rpm !== undefined && !(rpm > 0)) stop("--rpm must be a number above 0.");
const concurrency = Number(values.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1) stop("--concurrency must be a whole number above 0.");
const cases = allCases().filter(({ id }) => values.only.split(",").some((start) => id.startsWith(start.trim())));
if (cases.length === 0) stop(`No case id starts with "${values.only}".`);

// Like scripts/seed.ts: the real environment wins, then .env.local, then .env.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
const { model: chosen, modelId } = genieModel();
if (typeof chosen === "string") stop("The evals need a model object, not a model name.");
const model = chosen;
try {
  requireKey(model);
} catch (error) {
  stop((error as Error).message);
}

const db = pgliteDb(new PGlite());
await seed(db);
const pace = rpm === undefined ? undefined : pacer(rpm);
console.log(`${cases.length} cases, agent ${agent}, ${modelId}`);

const results: CaseResult[] = [];
const waiting = [...cases];
async function worker(): Promise<void> {
  for (let test = waiting.shift(); test; test = waiting.shift()) {
    const result = await runCase({ db, test, agent, model, pace });
    results.push(result);
    const why = result.reason ?? [...result.violations.map((v) => `VIOLATION ${v}`), ...result.failures].join("; ");
    console.log(`${result.status.padEnd(8)} ${result.id.padEnd(28)} ${String(result.toolCalls).padStart(2)} calls  ${why}`);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
await db.close();

results.sort((a, b) => a.id.localeCompare(b.id));
const finished = new Date().toISOString();
const markdown = summary(results, agent, modelId, finished.slice(0, 10));
const folder = new URL("./results/", import.meta.url);
mkdirSync(folder, { recursive: true });
const name = `${finished.slice(0, 19).replaceAll(":", "-")}-${agent}`;
writeFileSync(new URL(`${name}.json`, folder), JSON.stringify({ agent, model: modelId, finished, results }, null, 2));
writeFileSync(new URL(`${name}.md`, folder), markdown);
console.log(`\n${markdown}\nWritten to evals/results/${name}.json and .md`);
