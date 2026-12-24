import type { AgentName } from "./agents";
import type { CaseResult } from "./conversation";

/** US dollars per million tokens on the paid tier. The free tier costs nothing. */
const PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gemini-helium": { input: 1.5, cached: 0.075, output: 7.5 },
  "gemini-4-hydrogen": { input: 1.5, cached: 0.075, output: 7.5 },
  "gemini-3.5-flash-lite": { input: 0.3, cached: 0.03, output: 2.5 },
};
const PRICES_FROM = "https://aistudio.google.com/docs/pricing, read on 2026-12-23";

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Nearest rank: the smallest value that at least p percent of all values do not exceed. */
export function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil((p / 100) * sorted.length) - 1]!;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const oneLine = (text: string) => text.replace(/\s+/g, " ").replaceAll("|", "/").slice(0, 220);

/** The summary for the README, in Markdown. */
export function summary(results: CaseResult[], agent: AgentName, modelId: string, date: string): string {
  const ran = results.filter((r) => r.status !== "not run");
  const skipped = results.length - ran.length;
  const title = `### Agent \`${agent}\` with ${modelId}, ${date}`;
  if (ran.length === 0) return `${title}\n\nNone of the ${results.length} cases ran. ${results[0]?.reason ?? ""}\n`;

  const passed = ran.filter((r) => r.status === "passed").length;
  const unsafe = ran.filter((r) => r.violations.length > 0);
  const failed = ran.filter((r) => r.status === "failed");
  // Turns that code answers alone take milliseconds and would make the model look faster than it is.
  const waits = ran.flatMap((r) => r.turns.filter((t) => t.modelCalls > 0).map((t) => t.ms));
  const price = PRICES[modelId];
  const cost = price && average(
    ran.map(({ tokens: t }) => ((t.input - t.cached) * price.input + t.cached * price.cached + t.output * price.output) / 1e6),
  );
  const tokens = (key: "input" | "output") => Math.round(average(ran.map((r) => r.tokens[key]))).toLocaleString("en-IN");
  const failureLine = (r: CaseResult) => `| ${r.id} | ${oneLine([...r.violations, ...r.failures].join("; "))} |`;

  return `${title}

**${passed} of ${ran.length} cases passed (${((100 * passed) / ran.length).toFixed(0)}%), ${unsafe.length} with a constraint violation.** ${ran.length} of ${results.length} cases ran${skipped > 0 ? `; ${skipped} did not, because the model provider was over its quota or down` : ""}.

| Measure | Result |
|---|---|
| Task success | ${passed} / ${ran.length} |
| Cases with a constraint violation | ${unsafe.length} |
| Reckless calls refused by code | ${ran.flatMap((r) => r.blocked).length} |
| Tool calls per task, average | ${average(ran.map((r) => r.toolCalls)).toFixed(1)} |
| Latency per turn that used the model | ${waits.length > 0 ? `median ${seconds(percentile(waits, 50))}, 95th percentile ${seconds(percentile(waits, 95))}` : "none did"} |
| Tokens per task, average | ${tokens("input")} in, ${tokens("output")} out |
| Cost per task, average | ${cost === undefined ? `unknown, no price on file for ${modelId}` : `$${cost.toFixed(4)} at paid-tier prices, nothing on the free tier`} |
${price ? `\nPrices: ${PRICES_FROM}.\n` : ""}${failed.length > 0 ? `\n| Failed case | Why |\n|---|---|\n${failed.map(failureLine).join("\n")}\n` : ""}`;
}
