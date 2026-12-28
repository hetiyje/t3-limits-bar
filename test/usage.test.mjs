import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { renderUsage, summarize } from "../src/dashboard.mjs";
import { ICONS } from "../src/icons.mjs";
import { toProvider } from "../src/limits.mjs";
import { resolvePaths } from "../src/paths.mjs";
import { appearances, renderCss } from "../src/render.mjs";
import { buildTheme } from "../src/theme.mjs";
import { createPublisher } from "../src/updater.mjs";
import { DAY_MS, addReport, createUsageReader, dayOf } from "../src/usage.mjs";

const NOW = Date.parse("2026-12-23T09:00:00Z"); // A Wednesday.
const base = JSON.parse(fs.readFileSync(new URL("../src/stock-theme.json", import.meta.url), "utf8"));
const colors = appearances(base);
const bucket = (day, provider, tokens) => ({
  day,
  provider,
  totals: { uncachedInputTokens: tokens, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: 0, reasoningTokens: 5 },
});
const ago = (n) => dayOf(NOW - n * DAY_MS);
const options = { now: NOW, colors, height: 26, stale: "stale", drivers: [] };

test("adds up a day's models and keeps days whose logs were deleted", () => {
  const first = addReport({}, { buckets: [bucket("2026-12-01", "codex", 10), bucket("2026-12-01", "codex", 5), bucket("2026-12-01", "cursor", 7)] });
  assert.deepEqual(first, { "2026-12-01": { codex: 15, cursor: 7 } });
  const later = addReport(first, { buckets: [bucket("2026-12-01", "codex", 20), bucket("2026-12-01", "cursor", 3), bucket("2026-12-02", "cursor", 0)] });
  assert.deepEqual(later, { "2026-12-01": { codex: 20, cursor: 7 } });
});

test("reads the year once, then only recent days, and remembers them", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "t3-limits-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const paths = resolvePaths(home);
  const asked = [];
  let fail = false;
  const usage = createUsageReader(paths, async (_, since) => {
    asked.push(since);
    if (fail) throw new Error("T3 Code is closed");
    return { buckets: [bucket("2026-12-23", "codex", asked.length)] };
  });
  await usage.read(NOW);
  await usage.read(NOW + 300_000);
  fail = true;
  await assert.rejects(usage.read(NOW + 3 * DAY_MS));
  fail = false;
  await usage.read(NOW + 4 * DAY_MS); // The computer slept. This covers the gap since the last good read.
  assert.deepEqual(asked, ["2025-12-17", "2026-12-22", "2026-12-22", "2026-12-22"]);
  assert.deepEqual(createUsageReader(paths).days, { "2026-12-23": { codex: 4 } });
});

test("counts streaks, the busiest day and four levels", () => {
  const days = Object.fromEntries([1, 2, 10, 11, 12, 13].map((n, i) => [ago(n), { codex: 10 ** i, cursor: 1 }]));
  const usage = summarize(days, NOW);
  assert.equal(usage.streak, 2, "today is not over yet");
  assert.equal(usage.longest, 4);
  assert.equal(usage.today, 0);
  assert.equal(dayOf(usage.peak.at), ago(13));
  assert.equal(usage.tiles.length, 52 * 7 + 4);
  assert.equal(new Date(usage.tiles[0].at).getUTCDay(), 0, "weeks start on Sunday");
  assert.deepEqual([...new Set(usage.tiles.map((t) => t.level))].sort(), [0, 1, 2, 3, 4]);
  assert.equal(summarize({ ...days, [ago(0)]: { codex: 1 } }, NOW).streak, 3);
  assert.equal(summarize({ [ago(2)]: { codex: 1 } }, NOW).streak, 0);
  assert.equal(summarize({ [ago(400)]: { codex: 1 } }, NOW).total, 0, "older than the board");
});

test("draws nothing without usage, and escapes provider names", () => {
  assert.equal(renderUsage({}, options), "");
  const out = renderUsage({ [ago(0)]: { "x'\"</text><b>": 5 } }, options);
  assert.doesNotMatch(decodeURIComponent(out), /<b>/);
});

test("finds the logo of a provider that the usage report names differently", () => {
  const draw = (drivers) => renderUsage({ [ago(0)]: { some: 5 } }, { ...options, drivers });
  assert.match(draw(["someAgent"]), /id='burst'/);
  assert.doesNotMatch(draw(["codex"]), /id='burst'/);
});

test("a full year fits T3 Code's CSS limit beside ten providers", () => {
  const windows = ["Session", "Weekly", "Fable weekly"].map((label) => ({ label, usedPercent: 96, resetsAt: "2026-12-25T00:00:00Z" }));
  const drivers = Object.keys(ICONS);
  const providers = drivers.map((driver) =>
    toProvider({ instanceId: driver, driver, displayName: driver, enabled: true, usageLimits: { checkedAt: "2026-12-22T17:59:00Z", windows } }),
  );
  const usage = Object.fromEntries(Array.from({ length: 371 }, (_, n) => [ago(n), Object.fromEntries(drivers.map((d, i) => [d, n * 1e6 + i + 1]))]));
  const css = buildTheme(base, renderCss(providers, { showUsed: false, now: NOW, colors, usage })).css;
  assert.match(css, /html::before/);
  assert.ok(css.length < 100_000, `${css.length}`);
});

test("leaves the board out when it does not fit, and keeps the bar", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "t3-limits-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const paths = resolvePaths(home);
  fs.mkdirSync(paths.caches);
  const windows = [{ label: "Session", usedPercent: 4 }];
  fs.writeFileSync(path.join(paths.caches, "codex.json"), JSON.stringify({ driver: "codex", enabled: true, usageLimits: { windows } }));
  const published = (css) => {
    createPublisher(paths, { ...base, css })(NOW, new Map(), { [ago(0)]: { codex: 5 } });
    return JSON.parse(fs.readFileSync(path.join(paths.themes, "limits-bar.json"), "utf8")).css;
  };
  assert.match(published(""), /html::before/);
  const crowded = published(`/*${"x".repeat(90_000)}*/`);
  assert.doesNotMatch(crowded, /html::before/);
  assert.match(crowded, /body::after/);
});
