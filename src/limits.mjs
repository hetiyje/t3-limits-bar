// Reads the usage limits T3 Code already caches on disk. No tokens, no network.
import fs from "node:fs";
import path from "node:path";

export const WARN_AT = 80;
export const CRITICAL_AT = 95;

const clampPercent = (n) => Math.min(100, Math.max(0, n));
const time = (iso) => {
  const ms = Date.parse(iso ?? "");
  return Number.isFinite(ms) ? ms : null;
};

/** One provider status snapshot -> what the bar needs, or null when it has nothing to show. */
export function toProvider(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || snapshot.enabled !== true) return null;
  const windows = (snapshot.usageLimits?.windows ?? [])
    .filter((w) => typeof w?.usedPercent === "number" && Number.isFinite(w.usedPercent))
    .map((w) => ({
      label: String(w.label ?? w.kind ?? "Limit"),
      used: clampPercent(w.usedPercent),
      resetsAt: time(w.resetsAt),
    }));
  if (windows.length === 0) return null;
  return {
    id: String(snapshot.instanceId ?? snapshot.driver),
    driver: String(snapshot.driver ?? ""),
    name: String(snapshot.displayName ?? snapshot.driver ?? "Provider"),
    plan: String(snapshot.auth?.label ?? "").replace(/ Subscription$/, ""),
    checkedAt: time(snapshot.usageLimits.checkedAt),
    resetCredits: snapshot.usageLimits.resetCredits?.availableCount ?? 0,
    windows,
  };
}

/** The window closest to its limit. */
export const tightest = (provider) =>
  provider.windows.reduce((a, b) => (b.used > a.used ? b : a));

/** Reads every provider cache. A half-written file keeps its last good value. */
export function createReader(cachesDir) {
  const seen = new Map();
  return function read() {
    let names;
    try {
      names = fs.readdirSync(cachesDir).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
    for (const name of seen.keys()) if (!names.includes(name)) seen.delete(name);
    for (const name of names) {
      const file = path.join(cachesDir, name);
      try {
        const { mtimeMs, size } = fs.statSync(file);
        const last = seen.get(name);
        if (last?.mtimeMs === mtimeMs && last.size === size) continue;
        const provider = toProvider(JSON.parse(fs.readFileSync(file, "utf8")));
        seen.set(name, { mtimeMs, size, provider });
      } catch {
        // Being replaced right now. The next pass reads it.
      }
    }
    return [...seen.values()]
      .map((entry) => entry.provider)
      .filter(Boolean)
      .sort((a, b) => tightest(b).used - tightest(a).used || a.name.localeCompare(b.name));
  };
}
