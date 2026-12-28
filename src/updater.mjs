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

/** Returns a function that republishes the theme when limits, dev servers, usage, settings, or the minute change. */
export function createPublisher(paths, base) {
  const read = createReader(paths.caches);
  const file = path.join(paths.themes, `${THEME_ID}.json`);
  const colors = appearances(base);
  let last = "";
  let lastWrite = 0;
  let showUsed = false;
  return function publish(now = Date.now(), servers = new Map(), usage = {}) {
    const settings = readJson(paths.clientSettings);
    if (settings) showUsed = settings.usageLimitsShowUsed === true;
    const providers = read();
    const draw = (revision, usage) => renderCss(providers, { showUsed, now, colors, revision, usage }) + renderServers(servers, revision);
    const css = (revision) => {
      const full = draw(revision, usage);
      return fits(base, full) ? full : draw(revision); // With very many accounts, the limits matter more than the board.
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
  let days = usage.days;
  let failing = false;
  // A state file that exists but cannot be read is being replaced, so it does not mean stop.
  const owned = () => {
    const state = readJson(paths.state);
    return state ? state.updater === token : fs.existsSync(paths.state);
  };
  const update = () => {
    if (!owned()) return false;
    try {
      publish(Date.now(), servers, days);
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
  // This asks T3 Code, which may still be starting. The saved days show until it answers.
  const watchUsage = async () => {
    while (owned()) {
      let wait = USAGE_MS;
      try {
        days = await usage.read();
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
