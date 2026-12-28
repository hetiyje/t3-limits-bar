// Shows a day's tokens, split by model, when the mouse is on its tile. The board is one picture and a theme cannot add
// elements, so this borrows the first ones in the page's <head>, which are normally never shown: seven weekdays
// that follow the mouse from week to week, one tooltip, the numbers above the tiles, and one column per week, newest first.
import { labFinder } from "./labs.mjs";
import { clip, str } from "./svg.mjs";
import { WEEKS } from "./usage.mjs";

const TIP = 8;
const STATS = 5;
const FIRST_WEEK = TIP + STATS + 1;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const nth = (n) => `head > :nth-child(${n})`;

/** How much of its lab's colour each model of a day gets, from the largest to the smallest. */
const SHADES = [100, 72, 52, 38, 28];
const BAR = 232;
const GAP = 2;
const LINE = 17;
/** Where the lines start, below the bar. */
const LIST = 22;
const MODELS = 5;
/** One letter for each part of a day: the models and "other". Not c, d, m, n or t, which name other variables. */
const PARTS = [..."pqrsuv"];

/** The largest models of a day, with each lab's together, and the rest as one part. */
export function split({ tokens, models }, labOf) {
  const top = Object.entries(models).sort((a, b) => b[1] - a[1]).slice(0, MODELS);
  const labs = new Map();
  for (const [name, n] of top) labs.set(labOf(name), (labs.get(labOf(name)) ?? 0) + n);
  const parts = [...labs]
    .sort((a, b) => b[1] - a[1])
    .flatMap(([lab]) => top.filter(([name]) => labOf(name) === lab).map(([name, n], shade) => ({ name, n, lab, shade })));
  const rest = tokens - parts.reduce((sum, { n }) => sum + n, 0);
  if (parts.length > 0 && rest > tokens / 1000) parts.push({ name: "other", n: rest });
  return parts;
}

/** Several days as one, for the numbers above the tiles. */
export function combine(days) {
  const models = {};
  for (const day of days) for (const [name, n] of Object.entries(day.models)) models[name] = (models[name] ?? 0) + n;
  return { tokens: days.reduce((sum, day) => sum + day.tokens, 0), models };
}

/** Whole pixels that fill the bar, with a gap between parts. A tiny part still shows. */
export function widths(parts) {
  const room = BAR - GAP * (parts.length - 1);
  const total = parts.reduce((sum, { n }) => sum + n, 0);
  const sizes = parts.map(({ n }) => Math.max(2, Math.round((n / total) * room)));
  const largest = sizes.indexOf(Math.max(...sizes));
  sizes[largest] += room - sizes.reduce((a, b) => a + b, 0);
  return sizes;
}

/**
 * The variables of a day, or of a number if `i` is empty: its lines of text, and per part a piece of gradient like "blue 0 90px, transparent 0 92px". Side by
 * side the pieces make the bar. Alone, a piece is one plain colour for the first pixels, which makes the dot of its line.
 */
function describe(parts, i, { names, labs }, compact) {
  if (parts.length === 0) return "";
  const lines = parts.map(({ name, n }) => `${str(compact.format(n))}var(--n${names.indexOf(name)})`);
  let x = 0;
  const pieces = widths(parts).map((width, k) => {
    const { lab, shade } = parts[k];
    const color = `var(--c${labs.indexOf(lab) + 1}${shade ? `-${shade}` : ""})0 ${(x += width)}px`;
    return `--${PARTS[k]}${i}:${color}${k < parts.length - 1 ? `,#0000 0 ${(x += GAP)}px` : ""};`;
  });
  return `--m${i}:${lines.join("")};${pieces.join("")}`;
}

/**
 * @param {{ at: number, tokens: number, models: Record<string, number> }[]} tiles One per day, from a Sunday to today.
 * @param {{ days: object[], when: string }[]} stats The days that each number above the tiles is about.
 * @param {{ pitch: number, right: number, bottom: number, recent: number, compact: Intl.NumberFormat, boxes: { x: number, y: number, width: number, height: number }[] }} options
 *   Where the grid of tiles ends, from the window's edges, how many days to split by model, and
 *   where the numbers are, from the grid's top left corner.
 */
export function renderHover(tiles, stats, { pitch, right, bottom, recent, compact, boxes }) {
  const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  const labOf = labFinder();
  const parts = tiles.map((tile, i) => (i >= tiles.length - recent ? split(tile, labOf) : []));
  const totals = stats.map(({ days }) => combine(days));
  const statParts = totals.map((total) => split(total, labOf));
  const all = [...parts, ...statParts].flat();
  const names = [...new Set(["other", ...all.map((part) => part.name)])];
  // --c1 and up are the labs' colours, and --c0 is for "other". A lab without a colour is grey.
  const labs = [...new Set(all.map((part) => part.lab).filter(Boolean))];
  const palette = (mode) => labs.map((lab, i) => `--c${i + 1}: ${lab[mode] ?? lab.light ?? "var(--muted-foreground)"};`).join(" ");
  const labels = names.map((name, i) => `--n${i}: ${str(`\t${clip(name, 25)}\n`)};`).join(" ");
  const shades = [...new Set(all.filter((part) => part.shade > 0).map(({ lab, shade }) => `${labs.indexOf(lab) + 1}-${shade}`))]
    .map((id) => id.split("-"))
    .map(([lab, shade]) => `--c${lab}-${shade}: color-mix(in srgb, var(--c${lab}) ${SHADES[shade]}%, var(--popover));`)
    .join(" ");
  let weeks = "";
  for (let ago = 0; ago < WEEKS; ago++) {
    const start = (WEEKS - 1 - ago) * 7;
    const days = tiles.slice(start, start + 7).map((tile, i) => {
      const used = tile.tokens > 0 ? `--t${i}:${str(compact.format(tile.tokens))};` : "";
      return `--d${i}:${str(date.format(tile.at))};${used}${describe(parts[start + i], i, { names, labs }, compact)}`;
    });
    weeks += `head:has(> :nth-child(${FIRST_WEEK + ago}):hover) { --week: ${ago}; transition: none; }
@container style(--week: ${ago}) { ${nth(TIP)} { ${days.join("")} } }
`;
  }
  const weekdays = WEEKDAYS.map(
    (name, i) => `${nth(i + 1)} { top: ${i * pitch}px; }
head:has(> :nth-child(${i + 1}):hover) > :nth-child(${TIP}) { display: block; --day: ${i}; --title: var(--t${i}, "No") " tokens on ${name}, " var(--d${i}); --models: var(--m${i}, none); ${PARTS.map((part) => `--${part}: var(--${part}${i}, #0000 0 0);`).join(" ")} }
`,
  ).join("");
  const numbers = boxes.map(({ x, y, width, height }, i) => {
    if (totals[i].tokens === 0) return "";
    const box = nth(TIP + 1 + i);
    const left = Math.min(x, WEEKS * pitch + right - 8 - (BAR + 22)); // Inside the window.
    return `${box} { position: absolute; left: ${x}px; top: ${y}px; width: ${width}px; height: ${height}px; border-radius: 6px; }
${box}:hover { background: color-mix(in srgb, var(--foreground) 7%, transparent); }
head:has(> :nth-child(${TIP + 1 + i}):hover) > :nth-child(${TIP}) { display: block; left: ${left}px; right: auto; bottom: ${7 * pitch - y + 4}px; translate: none; --title: ${str(`${compact.format(totals[i].tokens)} tokens ${stats[i].when}`)}; --models: var(--m); ${describe(statParts[i], "", { names, labs }, compact)} }
`;
  }).join("");
  // From the tile's centre to the window's right edge.
  const edge = `(var(--week) * ${pitch}px + ${right + pitch / 2}px)`;
  // The week stays set while the mouse is on a weekday, because going back to "none" would take a day to start.
  return `@property --week { syntax: "<integer>"; inherits: true; initial-value: -999; }
head { position: fixed; right: ${right}px; bottom: ${bottom}px; z-index: 43; width: ${WEEKS * pitch}px; height: ${7 * pitch}px; flex-direction: row-reverse; cursor: default; user-select: none; transition: --week 1s 86400s; --c0: color-mix(in srgb, var(--muted-foreground) 25%, var(--popover)); ${palette("light")} ${shades} ${labels} }
html.dark > head { ${palette("dark")} }
html:hover:not(:has(> body:hover)) > head { display: flex; }
head > :nth-child(-n + 7), head > :nth-child(n + ${FIRST_WEEK}):nth-child(-n + ${TIP + STATS + WEEKS}), ${stats.map((_, i) => (totals[i].tokens > 0 ? `${nth(TIP + 1 + i)}, ` : "")).join("")}${nth(TIP)} { display: block; box-sizing: border-box; flex: none; width: ${pitch}px; height: 100%; overflow: hidden; font-size: 0; }
head > :nth-child(-n + 7) { position: absolute; right: calc(var(--week) * ${pitch}px); height: ${pitch}px; border-radius: 3.5px; }
head > :nth-child(-n + 7):hover { border: 1.5px solid var(--foreground); }
${nth(TIP)} {
  ${PARTS.map((part) => `--${part}: #0000 0 0;`).join(" ")}
  display: none; position: absolute; right: calc(var(--week) * ${pitch}px + ${pitch / 2}px); bottom: calc(${7 * pitch + 6}px - var(--day) * ${pitch}px);
  width: max-content; height: auto; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; pointer-events: none;
  background: var(--popover); color: var(--popover-foreground, var(--foreground)); box-shadow: 0 4px 16px rgb(0 0 0 / .3); font-family: var(--font-sans, system-ui, sans-serif);
  translate: max(100% - 100vw + ${edge} + 8px, min(50%, ${edge} - 8px));
}
${nth(TIP)}::before, ${nth(TIP)}::after { display: block; white-space: pre; tab-size: 44px; font-size: 11px; line-height: ${LINE}px; font-variant-numeric: tabular-nums; }
${nth(TIP)}::before { content: var(--title); font-size: 12px; font-weight: 600; }
${nth(TIP)}::after {
  content: var(--models); box-sizing: border-box; width: ${BAR}px; padding: ${LIST}px 0 0 16px; color: var(--muted-foreground);
  /* The bar with its round ends, then the dots. Backgrounds cannot be round, so the popup's colour covers
     the corners. The covers are a little larger, or a line would show around them when Windows scales the display. */
  background:
    radial-gradient(circle at 100% 50%, #0000 4px, var(--popover) 4.5px) 0 5px / 4px 10px no-repeat,
    radial-gradient(circle at 0 50%, #0000 4px, var(--popover) 4.5px) 100% 5px / 4px 10px no-repeat,
    linear-gradient(90deg, ${PARTS.map((part) => `var(--${part})`).join(", ")}) 0 6px / 100% 8px no-repeat,
    radial-gradient(circle at 5px 50%, #0000 3.5px, var(--popover) 4px) 0 ${LIST}px / 10px ${LINE}px repeat-y,
    ${PARTS.map((part, k) => `linear-gradient(var(--${part})) 1px ${LIST + k * LINE + 4}px / 8px 9px no-repeat`).join(", ")};
}
${weekdays}${numbers}${weeks}@container style(--week: 0) { head > :nth-child(n + ${tiles.length - (WEEKS - 1) * 7 + 1}):nth-child(-n + 7) { display: none; } }
`;
}
