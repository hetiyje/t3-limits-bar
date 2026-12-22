#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { disableAutostart, enableAutostart } from "./autostart.mjs";
import { createReader } from "./limits.mjs";
import { readJson, resolvePaths } from "./paths.mjs";
import { duration } from "./render.mjs";
import { THEME_ID, writeAtomic } from "./theme.mjs";
import { createPublisher, run } from "./updater.mjs";

const USAGE = `t3-limits-bar <command>

  on       Show the bar: publish the theme, select it, start the updater
  off      Hide the bar: restore your previous theme, stop the updater, undo autostart
  autostart  Show the bar now and after every Windows sign-in
  run      Run the updater in this terminal
  status   Print the limits the bar would show

  --home <dir>   T3 Code data directory (default: T3CODE_HOME or ~/.t3)
  --base <file>  Theme JSON to build on, instead of the stock T3 Code look`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { home: { type: "string" }, base: { type: "string" }, help: { type: "boolean", short: "h" } },
});
const paths = resolvePaths(values.home);
const state = readJson(paths.state) ?? {};
const command = values.help ? "help" : positionals[0];

function loadBase() {
  const file = values.base ? path.resolve(values.base) : (state.base ?? path.join(import.meta.dirname, "stock-theme.json"));
  const base = readJson(file);
  if (!base?.name) throw new Error(`${file} is not a T3 Code theme.`);
  return base;
}

/** The CLI has no id for the stock look. Clearing the default and removing our file falls back to it. */
const STOCK = "t3-code";

function selectTheme(id) {
  if (!fs.existsSync(paths.t3)) throw new Error(`${paths.t3} is missing. Open T3 Code once to create it.`);
  const args = [...(id === STOCK ? ["theme", "clear"] : ["theme", "set", id]), "--base-dir", paths.home];
  // .cmd files need a shell. Every argument is quoted, and ids are checked before they get here.
  const result =
    process.platform === "win32"
      ? spawnSync(`"${paths.t3}" ${args.map((a) => `"${a}"`).join(" ")}`, { shell: true, encoding: "utf8", windowsHide: true })
      : spawnSync(paths.t3, args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`t3 theme failed: ${(result.stderr || result.stdout || "").trim()}`);
}

const commands = {
  on() {
    const base = loadBase();
    const current = readJson(paths.serverSettings)?.defaultTheme || STOCK;
    const previous = current === THEME_ID ? (state.previous ?? STOCK) : current;
    writeAtomic(paths.state, JSON.stringify({ previous, base: values.base ? path.resolve(values.base) : state.base }));
    createPublisher(paths, base)();
    selectTheme(THEME_ID);
    spawn(process.execPath, [import.meta.filename, "run", "--home", paths.home], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
    console.log("Limits bar is on. Hover it for details. Turn it off with: t3-limits-bar off");
  },
  autostart() {
    commands.on();
    console.log(`Starts at sign-in: ${enableAutostart(import.meta.filename, paths.home)}`);
  },
  off() {
    disableAutostart();
    const previous = /^[a-z0-9-]+$/.test(state.previous ?? "") ? state.previous : STOCK;
    // Dropping the token stops the updater, so it cannot recreate the theme file removed below.
    writeAtomic(paths.state, JSON.stringify({ previous, base: state.base }));
    selectTheme(previous);
    fs.rmSync(paths.state, { force: true });
    fs.rmSync(path.join(paths.themes, `${THEME_ID}.json`), { force: true });
    console.log(`Limits bar is off. ${previous === STOCK ? "Stock theme" : `Theme "${previous}"`} restored.`);
  },
  run: () => run(paths, loadBase()),
  status() {
    const providers = createReader(paths.caches)();
    if (providers.length === 0) console.log(`No limits found in ${paths.caches}`);
    for (const p of providers) {
      console.log([p.name, p.plan].filter(Boolean).join(" - "));
      for (const w of p.windows) {
        const reset = w.resetsAt === null ? "" : `resets in ${duration(w.resetsAt - Date.now())}`;
        console.log(`  ${w.label.padEnd(14)} ${String(Math.round(w.used)).padStart(3)}% used  ${reset}`);
      }
    }
  },
  help: () => console.log(USAGE),
};

try {
  if (!Object.hasOwn(commands, command ?? "")) {
    console.error(USAGE);
    process.exitCode = 1;
  } else await commands[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
