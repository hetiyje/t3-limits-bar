// Tokens used per day, from T3 Code's own `t3 usage` command. It counts them from the logs on this computer.
import { exec, execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJson } from "./paths.mjs";
import { writeAtomic } from "./theme.mjs";

export const DAY_MS = 86_400_000;
/** The board shows this week and the 52 before it. */
export const WEEKS = 53;
const OPTIONS = { windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" };

/** The command counts in UTC days, so everything here does too. */
export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

async function t3Usage(paths, since) {
  const args = ["usage", "tokens", "--since", since, "--base-dir", paths.home];
  // .cmd files need a shell, so every argument is quoted.
  const { stdout } =
    process.platform === "win32"
      ? await promisify(exec)(`"${paths.t3}" ${args.map((a) => `"${a}"`).join(" ")}`, OPTIONS)
      : await promisify(execFile)(paths.t3, args, OPTIONS);
  return JSON.parse(stdout);
}

const isDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day);

/** Adds `fresh` to `saved`, both { day: { name: tokens } }. */
function merge(saved, fresh) {
  const merged = { ...saved };
  for (const [day, counts] of Object.entries(fresh)) {
    merged[day] = { ...merged[day] };
    // Some agents delete old logs, and then a day shrinks or goes missing. It still happened, so the larger number stays.
    for (const [name, tokens] of Object.entries(counts)) merged[day][name] = Math.max(tokens, merged[day][name] ?? 0);
  }
  return merged;
}

/** Adds a report's tokens to what was saved: `days` counts them by day and provider, `models` by day and model. */
export function addReport({ days = {}, models = {} }, report) {
  const byProvider = {};
  const byModel = {};
  const count = (into, day, name, tokens) => {
    into[day] ??= {};
    into[day][name] = (into[day][name] ?? 0) + tokens;
  };
  for (const { day, provider, model, totals } of report.buckets) {
    // Reasoning tokens are already part of the output.
    const tokens = totals.uncachedInputTokens + totals.cachedInputTokens + totals.cacheCreationTokens + totals.outputTokens;
    if (!isDay(day) || !(tokens > 0)) continue;
    count(byProvider, day, provider, tokens);
    count(byModel, day, (model || provider).replace(/-20\d{6}$/, ""), tokens); // Without a release date at the end.
  }
  return { days: merge(days, byProvider), models: merge(models, byModel) };
}

/** Returns a function that brings the saved usage up to date. `saved` holds what was saved last time. */
export function createUsageReader(paths, fetchReport = t3Usage) {
  let saved = { days: {}, models: {}, ...readJson(paths.usage) };
  let readAt = 0;
  const read = async (now = Date.now()) => {
    // The whole year once, which takes a few seconds. After that, only the days since the last read.
    const since = dayOf(readAt > 0 ? readAt - DAY_MS : now - WEEKS * 7 * DAY_MS);
    const next = addReport(saved, await fetchReport(paths, since));
    if (JSON.stringify(next) !== JSON.stringify(saved)) writeAtomic(paths.usage, JSON.stringify(next));
    saved = next;
    readAt = now;
    return saved;
  };
  return { saved, read };
}
