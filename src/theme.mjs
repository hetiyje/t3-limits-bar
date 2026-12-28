// Publishes the bar as a T3 Code environment theme. The server watches the directory and streams changes.
import fs from "node:fs";
import path from "node:path";

export const THEME_ID = "limits-bar";
const MAX_CSS = 100_000;

const combine = (base, css) => [base.css, css].filter(Boolean).join("\n");
export const fits = (base, css) => combine(base, css).length <= MAX_CSS;

export function buildTheme(base, css) {
  const combined = combine(base, css);
  if (combined.length > MAX_CSS) throw new Error(`Theme CSS is ${combined.length} characters. T3 Code allows ${MAX_CSS}.`);
  const { id: _id, version: _version, css: _css, ...theme } = base;
  return combined ? { ...theme, css: combined } : theme;
}

/** Writes beside the target and renames, so the watcher never reads half a file. */
export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const staging = `${file}.staging-${process.pid}`;
  fs.writeFileSync(staging, text);
  try {
    fs.renameSync(staging, file);
  } catch (error) {
    fs.rmSync(staging, { force: true });
    throw error;
  }
}
