import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { renderUsage, summarize } from "../src/dashboard.mjs";
import { split, widths } from "../src/hover.mjs";
import { labFinder } from "../src/labs.mjs";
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
const bucket = (day, provider, tokens, model = `${provider}-1`) => ({
  day,
  provider,
  model,
  totals: { uncachedInputTokens: tokens, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: 0, reasoningTokens: 5 },
});
const ago = (n) => dayOf(NOW - n * DAY_MS);
const options = { now: NOW, colors, height: 26, stale: "stale", drivers: [] };

test("adds up a day's models and keeps days whose logs were deleted", () => {
  const first = addReport({}, { buckets: [bucket("2026-12-01", "codex", 10), bucket("2026-12-01", "codex", 5, "mini-20260901"), bucket("2026-12-01", "cursor", 7, null)] });
  assert.deepEqual(first, { days: { "2026-12-01": { codex: 15, cursor: 7 } }, models: { "2026-12-01": { "codex-1": 10, mini: 5, cursor: 7 } } });
  const later = addReport(first, { buckets: [bucket("2026-12-01", "codex", 20), bucket("2026-12-01", "cursor", 3, null), bucket("2026-12-02", "cursor", 0)] });
  assert.deepEqual(later, { days: { "2026-12-01": { codex: 20, cursor: 7 } }, models: { "2026-12-01": { "codex-1": 20, mini: 5, cursor: 7 } } });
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
  assert.deepEqual(createUsageReader(paths).saved, { days: { "2026-12-23": { codex: 4 } }, models: { "2026-12-23": { "codex-1": 4 } } });
});

test("counts streaks, the busiest day and four levels", () => {
  const days = Object.fromEntries([1, 2, 10, 11, 12, 13].map((n, i) => [ago(n), { codex: 10 ** i, cursor: 1 }]));
  const usage = summarize({ days }, NOW);
  assert.equal(usage.streak.length, 2, "today is not over yet");
  assert.equal(usage.longest.length, 4);
  assert.equal(usage.today, 0);
  assert.equal(dayOf(usage.peak.at), ago(13));
  assert.equal(usage.tiles.length, 52 * 7 + 4);
  assert.equal(new Date(usage.tiles[0].at).getUTCDay(), 0, "weeks start on Sunday");
  assert.deepEqual([...new Set(usage.tiles.map((t) => t.level))].sort(), [0, 1, 2, 3, 4]);
  assert.equal(summarize({ days: { ...days, [ago(0)]: { codex: 1 } } }, NOW).streak.length, 3);
  assert.equal(summarize({ days: { [ago(2)]: { codex: 1 } } }, NOW).streak.length, 0);
  assert.equal(summarize({ days: { [ago(400)]: { codex: 1 } } }, NOW).total, 0, "older than the board");
});

test("draws nothing without usage, and escapes provider names", () => {
  assert.equal(renderUsage({}, options), "");
  const out = renderUsage({ days: { [ago(0)]: { "x'\"</text><b>": 5 } }, models: { [ago(0)]: { '";}</style><b>': 5 } } }, options);
  assert.doesNotMatch(out.replace(/url\("([^"]*)"\)/g, (_, url) => decodeURIComponent(url)), /<b>/);
  assert.doesNotMatch(out, /<\/style>|"5\\9 ";/);
});

test("finds the logo of a provider that the usage report names differently", () => {
  const draw = (drivers) => renderUsage({ days: { [ago(0)]: { some: 5 } } }, { ...options, drivers });
  assert.match(draw(["someAgent"]), /id='burst'/);
  assert.doesNotMatch(draw(["codex"]), /id='burst'/);
});

test("a full year fits T3 Code's CSS limit beside ten providers", () => {
  const windows = ["Session", "Weekly", "Fable weekly"].map((label) => ({ label, usedPercent: 96, resetsAt: "2026-12-25T00:00:00Z" }));
  const drivers = Object.keys(ICONS);
  const providers = drivers.map((driver) =>
    toProvider({ instanceId: driver, driver, displayName: driver, enabled: true, usageLimits: { checkedAt: "2026-12-22T17:59:00Z", windows } }),
  );
  const year = (name) => Object.fromEntries(Array.from({ length: 371 }, (_, n) => [ago(n), Object.fromEntries(drivers.map((d, i) => [name(d), n * 1e6 + i + 1]))]));
  const usage = { days: year((d) => d), models: year((d) => `${d}-large-6.1`) };
  const size = (providers, detail) => renderCss(providers, { showUsed: false, now: NOW, colors, usage, detail }).length;
  assert.ok(size(providers, -1) < 100_000, `${size(providers, -1)}`);
  assert.ok(size(providers.slice(0, 2), 75) < 100_000, `with models: ${size(providers.slice(0, 2), 75)}`);
});

test("names a day's largest models when the mouse is on its tile", () => {
  const usage = { days: { [ago(0)]: { codex: 100 }, [ago(1)]: { githubCopilot: 7 } }, models: { [ago(0)]: { a: 5, b: 60, c: 30 } } };
  const css = renderUsage(usage, options);
  assert.ok(css.includes(String.raw`--d3:"Dec 23";--t3:"100";--m3:"60"var(--n2)"30"var(--n3)"5"var(--n4)"5"var(--n0);--p3:var(--c2)0 136px,#0000 0 138px;--q3:var(--c3)0 206px,#0000 0 208px;--r3:var(--c4)0 219px,#0000 0 221px;--s3:var(--c0)0 232px;`), "today is the fourth day of this week");
  assert.ok(css.includes(String.raw`--d2:"Dec 22";--t2:"7";--m2:"7"var(--n1);--p2:var(--c1)0 232px;`), "a day saved without models names its provider");
  assert.ok(css.includes('--d1:"Dec 21";--d2'));
  assert.doesNotMatch(css, /--d4:"Dec 24"/);
  assert.doesNotMatch(renderUsage(usage, { ...options, detail: 0 }), /--m3:"/);
  assert.doesNotMatch(renderUsage(usage, { ...options, detail: -1 }), /--t3:/);
});

test("shows less in the tooltips, then leaves the board out when it does not fit, and keeps the bar", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "t3-limits-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const paths = resolvePaths(home);
  fs.mkdirSync(paths.caches);
  const windows = [{ label: "Session", usedPercent: 4 }];
  fs.writeFileSync(path.join(paths.caches, "codex.json"), JSON.stringify({ driver: "codex", enabled: true, usageLimits: { windows } }));
  const published = (css) => {
    createPublisher(paths, { ...base, css })(NOW, new Map(), { days: { [ago(0)]: { codex: 5 } } });
    return JSON.parse(fs.readFileSync(path.join(paths.themes, "limits-bar.json"), "utf8")).css;
  };
  assert.match(published(""), /html::before/);
  assert.match(published(""), /--t3:/);
  const provider = toProvider({ driver: "codex", enabled: true, usageLimits: { windows } });
  const board = renderCss([provider], { showUsed: false, now: NOW, colors, usage: { days: { [ago(0)]: { codex: 5 } } }, detail: -1 });
  const tight = published(`/*${"x".repeat(99_000 - board.length)}*/`);
  assert.ok(tight.includes("html::before") && !tight.includes("--t3:"), "board without tooltips");
  const crowded = published(`/*${"x".repeat(90_000)}*/`);
  assert.ok(!crowded.includes("html::before") && crowded.includes("body::after"), "bar only");
});

test("keeps a lab's models together, in shades of one colour", () => {
  const models = { "gpt-6": 50, "grok-5": 40, "gpt-6-mini": 9, "codex-auto-review": 1 };
  assert.deepEqual(split({ tokens: 120, models }, labFinder()).map(({ name, lab, shade }) => [name, lab?.light, shade]), [
    ["gpt-6", "#1f1f1f", 0],
    ["gpt-6-mini", "#1f1f1f", 1],
    ["codex-auto-review", "#1f1f1f", 2],
    ["grok-5", "#736cd3", 0],
    ["other", undefined, undefined],
  ]);
  const usage = { days: { [ago(1)]: { grok: 40 }, [ago(0)]: { codex: 120 } }, models: { [ago(1)]: { "grok-5": 40 }, [ago(0)]: models } };
  const css = renderUsage(usage, options);
  assert.match(css, /--p2:var\(--c1\)0 232px;/, "a day with one model has one colour");
  assert.match(css, /--p3:var\(--c2\)[^;]*;--q3:var\(--c2-1\)[^;]*;--r3:var\(--c2-2\)[^;]*;--s3:var\(--c1\)/);
  assert.match(css, /--c2-1: color-mix\(in srgb, var\(--c2\) /);
});

test("the parts of the bar fill it, and a tiny one still shows", () => {
  const sizes = widths([{ n: 1e9 }, { n: 1e8 }, { n: 1 }, { n: 1 }]);
  assert.equal(sizes.reduce((a, b) => a + b, 0) + 3 * 2, 232);
  assert.deepEqual(sizes.slice(2), [2, 2]);
});

test("finds a model's lab, and gives unknown labs a colour of their own", () => {
  const labOf = labFinder();
  const color = (name) => labOf(name).light;
  assert.equal(color("openai/GPT-6"), color("o4-mini"));
  assert.equal(color("devstral-2"), color("mistral-large"));
  assert.equal(labOf("composer-3"), labOf("composer-2.5-fast"));
  assert.equal(new Set(["gpt-6", "gemini-4", "grok-5", "composer-3", "north-1", "kimi-k3"].map(color)).size, 6);
  for (const name of ["one", "two", "three"]) labOf(name);
  assert.equal(color("four"), undefined, "grey");
});

test("splits the numbers above the tiles by model", () => {
  const days = { [ago(1)]: { codex: 100 }, [ago(2)]: { codex: 50 }, [ago(9)]: { codex: 30 } };
  const models = { [ago(1)]: { a: 60, b: 40 }, [ago(2)]: { b: 50 }, [ago(9)]: { c: 30 } };
  const css = renderUsage({ days, models }, options);
  const lines = (title) => css.match(new RegExp(`--title: "${title}"; --models: var\\(--m\\); --m:([^;]*);`))?.[1].replace(/var\(--n(\d+)\)/g, (_, n) => css.match(new RegExp(`--n${n}: ".9 (.)`))?.[1] ?? "?");
  assert.equal(lines("180 tokens in 12 months"), '"90"b"60"a"30"c');
  assert.equal(lines("100 tokens on Tue, Dec 22"), '"60"a"40"b', "busiest day");
  assert.equal(lines("150 tokens from Dec 21 to Dec 22"), '"90"b"60"a', "streaks");
  assert.doesNotMatch(css, /0 tokens on Wed/, "nothing to split today");
});
