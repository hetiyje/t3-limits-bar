import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createReader } from "./limits.mjs";
import { readJson } from "./paths.mjs";
import { appearances, renderCss, renderServers } from "./render.mjs";
import { createServerReader } from "./servers.mjs";
import { THEME_ID, buildTheme, fits, writeAtomic } from "./theme.mjs";
import { createUsageReader } from "./usage.mjs";

const TICK_MS = 2_000;
const HEARTBEAT_MS = 60_000;
const SERVERS_MS = 5_000;
const USAGE_MS = 5 * 60_000;
const USAGE_RETRY_MS = 60_000;
/** Days that are split by model on the usage board: all, or as many as fit. -1 is a board without tooltips. */
const DETAILS = [Infinity, ...Array.from({ length: 24 }, (_, i) => 360 - i * 15), 0, -1];

/** Returns a function that republishes the theme when limits, dev servers, usage, settings, or the minute change. */
export function createPublisher(paths, base) {
  const read = createReader(paths.caches);
  const file = path.join(paths.themes, `${THEME_ID}.json`);
  const colors = appearances(base);
  let last = "";
  let lastWrite = 0;
  let showUsed = false;
  let step = 0;
  return function publish(now = Date.now(), servers = new Map(), usage = {}) {
    const settings = readJson(paths.clientSettings);
    if (settings) showUsed = settings.usageLimitsShowUsed === true;
    const providers = read();
    const draw = (revision, usage, detail) => renderCss(providers, { showUsed, now, colors, revision, usage, detail }) + renderServers(servers, revision);
    const css = (revision) => {
      // With very many accounts there is less room. First the older days lose their models, then the board goes. The limits stay.
      // Starts one step above what fitted last time, to save drawing it all again.
      for (step = Math.max(0, step - 1); step < DETAILS.length; step++) {
        const full = draw(revision, usage, DETAILS[step]);
        if (fits(base, full)) return full;
      }
      return draw(revision);
    };
    const body = css(0);
    if (body === last && now - lastWrite < HEARTBEAT_MS) return false;
    writeAtomic(file, `${JSON.stringify(buildTheme(base, css(Math.floor(now / 1000))), null, 2)}\n`);
    last = body;
    lastWrite = now;
    return true;
  };
}

/** Runs until `off`, or until a newer updater takes over the state file. */
export async function run(paths, base, log = console.log, readServers = createServerReader(), usage = createUsageReader(paths)) {
  const token = crypto.randomUUID();
  const publish = createPublisher(paths, base);
  writeAtomic(paths.state, JSON.stringify({ ...readJson(paths.state), updater: token, pid: process.pid }));
  log(`Updating ${THEME_ID} from ${paths.caches}`);
  let servers = new Map();
  let saved = usage.saved;
  let failing = false;
  // A state file that exists but cannot be read is being replaced, so it does not mean stop.
  const owned = () => {
    const state = readJson(paths.state);
    return state ? state.updater === token : fs.existsSync(paths.state);
  };
  const update = () => {
    if (!owned()) return false;
    try {
      publish(Date.now(), servers, saved);
      failing = false;
    } catch (error) {
      if (!failing) log(`Could not publish: ${error.message}`);
      failing = true;
    }
    return true;
  };
  // Runs beside the loop below, so a slow scan does not hold up the bar. If a scan fails, no port is better than an old one.
  const watchServers = async () => {
    while (owned()) {
      servers = await readServers().catch(() => new Map());
      update();
      await sleep(SERVERS_MS, undefined, { ref: false }); // Does not keep the process alive once the bar stops.
    }
  };
  // This asks T3 Code, which may still be starting. The saved usage shows until it answers.
  const watchUsage = async () => {
    while (owned()) {
      let wait = USAGE_MS;
      try {
        saved = await usage.read();
      } catch {
        wait = USAGE_RETRY_MS;
      }
      update();
      await sleep(wait, undefined, { ref: false });
    }
  };
  watchServers();
  watchUsage();
  while (update()) await sleep(TICK_MS);
  log("Stopped.");
}
