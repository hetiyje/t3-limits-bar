import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { startupScript } from "../src/autostart.mjs";
import { ICONS } from "../src/icons.mjs";
import { headlessCommand, startOutside } from "../src/launch.mjs";
import { createReader, toProvider } from "../src/limits.mjs";
import { readJson, resolvePaths } from "../src/paths.mjs";
import { appearances, duration, level, renderCss } from "../src/render.mjs";
import { applySidebar } from "../src/sidebar.mjs";
import { str } from "../src/svg.mjs";
import { buildTheme } from "../src/theme.mjs";
import { createPublisher, run } from "../src/updater.mjs";

const NOW = Date.parse("2026-12-22T18:00:00Z");
const base = JSON.parse(fs.readFileSync(new URL("../src/stock-theme.json", import.meta.url), "utf8"));
const colors = appearances(base);
const snapshot = (over = {}, windows = [{ label: "Session", usedPercent: 4, resetsAt: "2026-12-22T20:48:30Z" }]) => ({
  instanceId: "codex",
  driver: "codex",
  displayName: "Codex",
  enabled: true,
  auth: { label: "ChatGPT Plus Subscription", email: "person@example.com" },
  usageLimits: { checkedAt: "2026-12-22T17:59:00Z", windows },
  ...over,
});
const css = (list, over) => renderCss(list.map(toProvider), { showUsed: false, now: NOW, colors, ...over });
function tempHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "t3-limits-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, "caches"));
  return resolvePaths(home);
}

test("skips providers that are disabled or report no windows", () => {
  assert.equal(toProvider(snapshot({ enabled: false })), null);
  assert.equal(toProvider(snapshot({}, [])), null);
  assert.equal(toProvider(snapshot({ usageLimits: undefined })), null);
  assert.equal(toProvider(null), null);
});

test("clamps percentages and tolerates missing resets", () => {
  const p = toProvider(snapshot({}, [{ label: "A", usedPercent: 140 }, { label: "B", usedPercent: "x" }]));
  assert.deepEqual(p.windows, [{ label: "A", used: 100, resetsAt: null }]);
  assert.equal(p.plan, "ChatGPT Plus");
});

test("puts the tightest provider first and keeps the last good value of a half-written file", (t) => {
  const { caches } = tempHome(t);
  const write = (name, text) => fs.writeFileSync(path.join(caches, name), text);
  write("codex.json", JSON.stringify(snapshot()));
  write("cursor.json", JSON.stringify(snapshot({ displayName: "Cursor" }, [{ label: "Weekly", usedPercent: 90 }])));
  const read = createReader(caches);
  assert.deepEqual(read().map((p) => p.name), ["Cursor", "Codex"]);
  write("codex.json", '{"enabled": tr');
  assert.deepEqual(read().map((p) => p.name), ["Cursor", "Codex"]);
  fs.rmSync(path.join(caches, "codex.json"));
  assert.deepEqual(read().map((p) => p.name), ["Cursor"]);
});

test("formats reset times", () => {
  assert.equal(duration(-5), "now");
  assert.equal(duration(20_000), "1m");
  assert.equal(duration(168 * 60_000), "2h 48m");
  assert.equal(duration((4 * 24 + 6) * 3_600_000), "4d 6h");
});

test("warns at 80 and turns critical at 95", () => {
  assert.deepEqual([79.9, 80, 94.9, 95].map(level), ["ok", "warn", "warn", "critical"]);
});

test("follows the used or remaining setting", () => {
  assert.match(css([snapshot()]), /Session 96% left/);
  assert.match(css([snapshot()], { showUsed: true }), /Session 4% used/);
});

test("never publishes the account email", () => {
  assert.ok(!css([snapshot()]).includes("example.com"));
});

test("provider names cannot break out of the CSS or the SVG", () => {
  const evil = `"; } body { display:none } </svg><script>'\\`;
  const out = css([snapshot({ displayName: evil })]);
  assert.ok(!out.includes("display:none }"));
  assert.ok(!out.includes("<script>"));
  assert.equal(str('a"b\\'), '"a\\22 b\\5c "');
  for (const [, uri] of out.matchAll(/url\("([^"]*)"\)/g)) assert.doesNotThrow(() => decodeURIComponent(uri));
});

test("loads nothing remote and fits T3 Code's CSS limit with many providers", () => {
  const windows = ["Session", "Weekly", "Fable weekly"].map((label) => ({ label, usedPercent: 96, resetsAt: "2026-12-25T00:00:00Z" }));
  const out = css(Array.from({ length: 8 }, (_, i) => snapshot({ displayName: `Provider ${i}` }, windows)));
  for (const [, target] of out.matchAll(/url\("?([^"]{5})/g)) assert.equal(target, "data:");
  assert.ok(buildTheme(base, out).css.length < 100_000, `${out.length}`);
});

test("keeps the base theme's own CSS and colours", () => {
  const theme = buildTheme({ ...base, css: ".mine{}" }, "body{}");
  assert.equal(theme.css, ".mine{}\nbody{}");
  assert.deepEqual(theme.colors, base.colors);
});

test("publishes on change or each minute, not every tick", (t) => {
  const paths = tempHome(t);
  const file = path.join(paths.caches, "codex.json");
  fs.writeFileSync(file, JSON.stringify(snapshot()));
  const publish = createPublisher(paths, base);
  assert.equal(publish(NOW), true);
  assert.equal(publish(NOW + 2_000), false);
  fs.writeFileSync(file, JSON.stringify(snapshot({}, [{ label: "Session", usedPercent: 55 }])));
  assert.equal(publish(NOW + 4_000), true);
  assert.equal(publish(NOW + 6_000), false);
  assert.equal(publish(NOW + 64_000), true);
  const servers = new Map([["thread", [5173]]]);
  assert.equal(publish(NOW + 66_000, servers), true);
  assert.equal(publish(NOW + 68_000, servers), false);
  assert.deepEqual(fs.readdirSync(paths.themes), ["limits-bar.json"]);
});

test("the updater draws the bar and stops with its state file, even while the search for servers hangs", { timeout: 8_000 }, async (t) => {
  const paths = tempHome(t);
  fs.writeFileSync(path.join(paths.caches, "codex.json"), JSON.stringify(snapshot()));
  const done = run(paths, base, () => {}, () => new Promise(() => {}));
  assert.deepEqual(fs.readdirSync(paths.themes), ["limits-bar.json"]);
  fs.writeFileSync(paths.state, "{}");
  await done;
});

test("the startup script quotes paths and escapes percent signs", () => {
  const script = startupScript("C:\\Program Files\\node.exe", "C:\\100%\\cli.mjs", "C:\\a b");
  assert.ok(script.includes('"C:\\Program Files\\node.exe" "C:\\100%%\\cli.mjs" run --home "C:\\a b"'));
});

test("icons are safe to embed, and unknown providers get a letter", () => {
  for (const [name, draw] of Object.entries(ICONS)) {
    const markup = draw("#123456");
    assert.doesNotMatch(markup, /["\n]|undefined|<(svg|text|image|style|script)/, name);
    assert.ok(markup.length < 1_200, name);
  }
  const bar = (driver) => css([snapshot({ driver, displayName: "Zed" })]);
  assert.match(bar("mystery"), />Z<\/text>/);
  assert.match(bar("constructor"), />Z<\/text>/);
  assert.doesNotMatch(bar("grok"), />Z<\/text>/);
});

test("ten providers with real icons fit T3 Code's CSS limit", () => {
  const windows = ["Session", "Weekly", "Fable weekly"].map((label) => ({ label, usedPercent: 96, resetsAt: "2026-12-25T00:00:00Z" }));
  const out = css(Object.keys(ICONS).map((driver) => snapshot({ driver, displayName: driver }, windows)));
  const total = buildTheme(base, out).css.length;
  assert.ok(total < 100_000, `${total}`);
});

test("starts the updater through Windows, whatever the folder is called", { skip: process.platform !== "win32" }, async (t) => {
  const { home } = tempHome(t);
  const paths = resolvePaths(path.join(home, "it's 100% & Иван"));
  fs.mkdirSync(paths.caches, { recursive: true });
  fs.writeFileSync(path.join(paths.caches, "codex.json"), JSON.stringify(snapshot()));
  const cli = fileURLToPath(new URL("../src/cli.mjs", import.meta.url));
  assert.equal(startOutside(headlessCommand(process.execPath, cli, paths.home)), true);
  const until = async (done) => {
    for (let i = 0; i < 100 && !done(); i++) await sleep(100);
    return done();
  };
  assert.ok(await until(() => fs.existsSync(path.join(paths.themes, "limits-bar.json"))), "the updater published");
  const { pid } = JSON.parse(fs.readFileSync(paths.state, "utf8"));
  // Without its state file the updater stops. Wait for that, so it cannot write into a deleted folder.
  fs.rmSync(paths.state);
  const running = () => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  assert.ok(await until(() => !running()), "the updater stopped");
});

test("the sidebar command changes only the sidebar settings", (t) => {
  const { clientSettings: file } = tempHome(t);
  const apply = (before) => {
    if (before) fs.writeFileSync(file, JSON.stringify(before));
    applySidebar(file, new Date(NOW));
    return readJson(file);
  };
  const sidebar = apply();
  assert.equal(sidebar.boringSidebarEnabled, true);
  assert.equal(sidebar.boringSidebarMultilineRows, true);
  assert.deepEqual(sidebar.sidebarRowLayout.top, ["projectIcon", "title:truncate", "time"]);
  assert.deepEqual(sidebar.sidebarRowLayout.middle, []);
  assert.deepEqual(sidebar.sidebarRowLayout.bottom, ["terminals", "agents"]);
  assert.ok(sidebar.sidebarRowLayout.keep.includes("bottom"));
  assert.equal(sidebar.sidebarRowLayoutSetAt, "2026-12-22T18:00:00.000Z");
  const own = { fontSizeInterface: 16, favorites: [{ model: "a" }] };
  assert.deepEqual(apply({ ...own, boringSidebarEnabled: false, sidebarRowLayout: { top: ["time"] } }), { ...own, ...sidebar });
  assert.deepEqual(apply({ settings: own }), { settings: { ...own, ...sidebar } });
});

test("a settings file that cannot be read is left alone", (t) => {
  const { clientSettings: file } = tempHome(t);
  applySidebar(file);
  fs.writeFileSync(file, "{ broken");
  assert.throws(() => applySidebar(file), /Nothing was changed/);
  assert.equal(fs.readFileSync(file, "utf8"), "{ broken");
});
