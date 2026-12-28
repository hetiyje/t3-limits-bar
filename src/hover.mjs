// Shows a day's tokens and models when the mouse is on its tile. The board is one picture and a theme cannot add
// elements, so this borrows the first ones in the page's <head>, which are normally never shown: seven weekdays
// that follow the mouse from week to week, one tooltip, and one column per week, newest first.
import { clip, str } from "./svg.mjs";
import { WEEKS } from "./usage.mjs";

const TIP = 8;
const FIRST_WEEK = TIP + 1;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const nth = (n) => `head > :nth-child(${n})`;

/** The largest models by name, and the rest as one line. */
function modelLines({ tokens, models }, limit, compact) {
  const top = Object.entries(models).sort((a, b) => b[1] - a[1]).slice(0, limit);
  const rest = tokens - top.reduce((sum, [, n]) => sum + n, 0);
  const lines = top.map(([name, n]) => `${compact.format(n)}\t${clip(name, 32)}`);
  if (top.length > 0 && rest > tokens / 1000) lines.push(`${compact.format(rest)}\tother`);
  return lines.join("\n");
}

/**
 * @param {{ at: number, tokens: number, models: Record<string, number> }[]} tiles One per day, from a Sunday to today.
 * @param {{ pitch: number, right: number, bottom: number, limit: number, compact: Intl.NumberFormat }} options
 *   Where the grid of tiles ends, from the window's edges, and how many models to name per day.
 */
export function renderHover(tiles, { pitch, right, bottom, limit, compact }) {
  const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  let weeks = "";
  for (let ago = 0; ago < WEEKS; ago++) {
    const start = (WEEKS - 1 - ago) * 7;
    const days = tiles.slice(start, start + 7).map((tile, i) => {
      const lines = modelLines(tile, limit, compact);
      const used = tile.tokens > 0 ? `--t${i}:${str(compact.format(tile.tokens))};` : "";
      return `--d${i}:${str(date.format(tile.at))};${used}${lines ? `--m${i}:${str(lines)};` : ""}`;
    });
    weeks += `head:has(> :nth-child(${FIRST_WEEK + ago}):hover) { --week: ${ago}; transition: none; }
@container style(--week: ${ago}) { ${nth(TIP)} { ${days.join("")} } }
`;
  }
  const weekdays = WEEKDAYS.map(
    (name, i) => `${nth(i + 1)} { top: ${i * pitch}px; }
head:has(> :nth-child(${i + 1}):hover) > :nth-child(${TIP}) { display: block; --day: ${i}; --title: var(--t${i}, "No") " tokens on ${name}, " var(--d${i}); --models: var(--m${i}, none); }
`,
  ).join("");
  // From the tile's centre to the window's right edge.
  const edge = `(var(--week) * ${pitch}px + ${right + pitch / 2}px)`;
  // The week stays set while the mouse is on a weekday, because going back to "none" would take a day to start.
  return `@property --week { syntax: "<integer>"; inherits: true; initial-value: -999; }
head { position: fixed; right: ${right}px; bottom: ${bottom}px; z-index: 43; width: ${WEEKS * pitch}px; height: ${7 * pitch}px; flex-direction: row-reverse; cursor: default; user-select: none; transition: --week 1s 86400s; }
html:hover:not(:has(> body:hover)) > head { display: flex; }
head > :nth-child(-n + ${TIP + WEEKS}) { display: block; box-sizing: border-box; flex: none; width: ${pitch}px; height: 100%; overflow: hidden; font-size: 0; }
head > :nth-child(-n + 7) { position: absolute; right: calc(var(--week) * ${pitch}px); height: ${pitch}px; border-radius: 3.5px; }
head > :nth-child(-n + 7):hover { border: 1.5px solid var(--foreground); }
${nth(TIP)} {
  display: none; position: absolute; right: calc(var(--week) * ${pitch}px + ${pitch / 2}px); bottom: calc(${7 * pitch + 6}px - var(--day) * ${pitch}px);
  width: max-content; height: auto; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; pointer-events: none;
  background: var(--popover); color: var(--popover-foreground, var(--foreground)); box-shadow: 0 4px 16px rgb(0 0 0 / .3); font-family: var(--font-sans, system-ui, sans-serif);
  translate: max(100% - 100vw + ${edge} + 8px, min(50%, ${edge} - 8px));
}
${nth(TIP)}::before, ${nth(TIP)}::after { display: block; white-space: pre; tab-size: 44px; font-size: 11px; line-height: 17px; font-variant-numeric: tabular-nums; }
${nth(TIP)}::before { content: var(--title); font-size: 12px; font-weight: 600; }
${nth(TIP)}::after { content: var(--models); color: var(--muted-foreground); }
${weekdays}${weeks}@container style(--week: 0) { head > :nth-child(n + ${tiles.length - (WEEKS - 1) * 7 + 1}):nth-child(-n + 7) { display: none; } }
`;
}
