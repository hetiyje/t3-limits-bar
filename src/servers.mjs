// Finds the dev servers each thread is running. T3 Code puts the thread's id in the environment of its terminals
// and agents, and everything they start inherits it. Windows only.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const OPTIONS = { windowsHide: true, timeout: 20_000, maxBuffer: 16 * 1024 * 1024 };
const SCRIPT = fileURLToPath(new URL("./threads.ps1", import.meta.url));
const RETRY_MS = 60_000;
/** Windows hands out ports from here up. Build tools open many for themselves, so they are not sites. */
const FIRST_DYNAMIC_PORT = 49_152;
/** Node's debugger takes 9229, or the next free port. */
const isDebugger = (port) => port >= 9229 && port < 9240;

const run = async (file, args) => (await promisify(execFile)(file, args, OPTIONS)).stdout;

const netstat = async () => (process.platform === "win32" ? run("netstat.exe", ["-ano"]) : "");

/** Which thread started each of these processes, by process id. */
async function readThreads(ids) {
  const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, ...ids.map(String)];
  const output = await run("powershell.exe", args);
  return new Map(Array.from(output.matchAll(/^(\d+) (\S+)/gm), ([, id, thread]) => [+id, thread]));
}

/** Listening ports by process id, from `netstat -ano`. The state is translated, so this goes by the remote port 0. */
export function listening(text) {
  const ports = new Map();
  for (const [, port, id] of text.matchAll(/^ *TCP +\S+:(\d+) +\S+:0 .*?(\d+)\s*$/gm)) {
    if (port >= FIRST_DYNAMIC_PORT || isDebugger(port)) continue;
    if (!ports.has(+id)) ports.set(+id, new Set());
    ports.get(+id).add(+port);
  }
  return ports;
}

/** Returns a function that lists the ports of each thread's dev servers, lowest first. The parameters are for tests. */
export function createServerReader(list = netstat, threadsOf = readThreads) {
  const known = new Map(); // Process id -> its ports, and its thread if it has one.
  let retryAt = 0;
  return async function read(now = Date.now()) {
    const ports = listening(await list());
    for (const [id, entry] of known) {
      const current = ports.get(id);
      // Windows gives the id of an ended process to a new one. If none of the ports are the same, look again.
      if (!current || ![...current].some((port) => entry.ports.has(port))) known.delete(id);
      else entry.ports = current;
    }
    // A process keeps the environment it started with, so each one is read once.
    const unread = [...ports.keys()].filter((id) => !known.has(id));
    if (unread.length > 0 && now >= retryAt) {
      try {
        const threads = await threadsOf(unread);
        for (const id of unread) known.set(id, { ports: ports.get(id), thread: threads.get(id) });
      } catch {
        retryAt = now + RETRY_MS;
      }
    }
    const servers = new Map();
    for (const entry of known.values()) {
      if (entry.thread) servers.set(entry.thread, new Set([...(servers.get(entry.thread) ?? []), ...entry.ports]));
    }
    return new Map(Array.from(servers, ([thread, found]) => [thread, [...found].sort((a, b) => a - b)]));
  };
}
