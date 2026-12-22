import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createReader } from "./limits.mjs";
import { readJson } from "./paths.mjs";
import { appearances, renderCss } from "./render.mjs";
import { THEME_ID, buildTheme, writeAtomic } from "./theme.mjs";

const TICK_MS = 2_000;
const HEARTBEAT_MS = 60_000;

/** Returns a function that republishes the theme when limits, settings, or the minute change. */
export function createPublisher(paths, base) {
  const read = createReader(paths.caches);
  const file = path.join(paths.themes, `${THEME_ID}.json`);
  const colors = appearances(base);
  let last = "";
  let lastWrite = 0;
  let showUsed = false;
  return function publish(now = Date.now()) {
    const settings = readJson(paths.clientSettings);
    if (settings) showUsed = settings.usageLimitsShowUsed === true;
    const providers = read();
    const body = renderCss(providers, { showUsed, now, colors });
    if (body === last && now - lastWrite < HEARTBEAT_MS) return false;
    const css = renderCss(providers, { showUsed, now, colors, revision: Math.floor(now / 1000) });
    writeAtomic(file, `${JSON.stringify(buildTheme(base, css), null, 2)}\n`);
    last = body;
    lastWrite = now;
    return true;
  };
}

/** Runs until `off`, or until a newer updater takes over the state file. */
export async function run(paths, base, log = console.log) {
  const token = crypto.randomUUID();
  const publish = createPublisher(paths, base);
  writeAtomic(paths.state, JSON.stringify({ ...readJson(paths.state), updater: token, pid: process.pid }));
  log(`Updating ${THEME_ID} from ${paths.caches}`);
  let failing = false;
  // A state file that exists but cannot be read is being replaced, so it does not mean stop.
  const owned = () => {
    const state = readJson(paths.state);
    return state ? state.updater === token : fs.existsSync(paths.state);
  };
  while (owned()) {
    try {
      publish();
      failing = false;
    } catch (error) {
      if (!failing) log(`Could not publish: ${error.message}`);
      failing = true;
    }
    await sleep(TICK_MS);
  }
  log("Stopped.");
}
