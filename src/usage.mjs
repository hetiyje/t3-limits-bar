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

/** Adds a report's tokens to `days`, a { day: { provider: tokens } } object. The larger number stays. */
export function addReport(days, report) {
  const fresh = {};
  for (const { day, provider, totals } of report.buckets) {
    // Reasoning tokens are already part of the output.
    const tokens = totals.uncachedInputTokens + totals.cachedInputTokens + totals.cacheCreationTokens + totals.outputTokens;
    if (!isDay(day) || !(tokens > 0)) continue;
    fresh[day] ??= {};
    fresh[day][provider] = (fresh[day][provider] ?? 0) + tokens;
  }
  const merged = { ...days };
  for (const [day, providers] of Object.entries(fresh)) {
    merged[day] = { ...merged[day] };
    // Some agents delete old logs, and then a day shrinks or goes missing. It still happened.
    for (const [provider, tokens] of Object.entries(providers)) merged[day][provider] = Math.max(tokens, merged[day][provider] ?? 0);
  }
  return merged;
}

/** Returns a function that brings the saved days up to date. `days` holds what was saved last time. */
export function createUsageReader(paths, fetchReport = t3Usage) {
  let days = readJson(paths.usage)?.days ?? {};
  let readAt = 0;
  const read = async (now = Date.now()) => {
    // The whole year once, which takes a few seconds. After that, only the days since the last read.
    const since = dayOf(readAt > 0 ? readAt - DAY_MS : now - WEEKS * 7 * DAY_MS);
    const next = addReport(days, await fetchReport(paths, since));
    if (JSON.stringify(next) !== JSON.stringify(days)) writeAtomic(paths.usage, JSON.stringify({ days: next }));
    days = next;
    readAt = now;
    return days;
  };
  return { days, read };
}
