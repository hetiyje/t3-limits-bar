// The usage board: one tile per day, like GitHub's contribution graph. The button is html::after and the board
// is html::before, since the limits bar already uses both of body's.
import { renderHover } from "./hover.mjs";
import { CHAR, END, icon, image, str, text } from "./svg.mjs";
import { DAY_MS, WEEKS, dayOf } from "./usage.mjs";

export const BUTTON_WIDTH = 116;
const MIN_WIDTH = 720;
const PITCH = 12;
const LEFT = 46;
const TOP = 80;
const STAT_WIDTH = 136;
const PAD = 14;
const WIDTH = LEFT + WEEKS * PITCH + PAD;
/** From the last row of tiles to the end of the board, for the legend and the providers. */
const FOOT = 40;
/** One hue, from a quiet day to a busy one. The order flips in dark mode, so busy days always stand out most. */
const RAMP = {
  light: ["#9dc8f7", "#519ced", "#2370cd", "#0e3d7e"],
  dark: ["#0f4a96", "#2370cd", "#519ced", "#b6d5f8"],
};
/** Names that are not just the provider's id with a capital letter. */
const NAMES = new Map([["githubCopilot", "GitHub Copilot"], ["opencode", "OpenCode"]]);

const nameOf = (id) => NAMES.get(id) ?? id.charAt(0).toUpperCase() + id.slice(1);

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 });
const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const plural = (n) => `${n} day${n === 1 ? "" : "s"}`;

/** Totals, streaks (as lists of their days) and tiles for the last 53 weeks. */
export function summarize({ days = {}, models = {} }, now) {
  const today = Date.parse(dayOf(now));
  const start = today - (new Date(today).getUTCDay() + (WEEKS - 1) * 7) * DAY_MS;
  const tiles = [];
  const providers = new Map();
  let streak = [];
  let longest = [];
  for (let at = start; at <= today; at += DAY_MS) {
    let tokens = 0;
    for (const [provider, n] of Object.entries(days[dayOf(at)] ?? {})) {
      tokens += n;
      providers.set(provider, (providers.get(provider) ?? 0) + n);
    }
    // Days saved before models were kept still know their providers.
    tiles.push({ at, tokens, models: models[dayOf(at)] ?? Object.fromEntries(Object.entries(days[dayOf(at)] ?? {}).map(([id, n]) => [nameOf(id), n])) });
    if (tokens > 0) {
      streak = [...streak, tiles.at(-1)];
      if (streak.length > longest.length) longest = streak;
    } else if (at < today) streak = []; // A day that has only just started does not end one.
  }
  // Four equal groups of active days, so one huge day does not make every other day look empty.
  const active = tiles.map((t) => t.tokens).filter(Boolean).sort((a, b) => a - b);
  const steps = [0.25, 0.5, 0.75].map((part) => active[Math.floor(active.length * part)]);
  for (const tile of tiles) tile.level = tile.tokens > 0 ? 1 + steps.filter((step) => tile.tokens >= step).length : 0;
  return {
    tiles,
    streak,
    longest,
    total: active.reduce((a, b) => a + b, 0),
    today: tiles.at(-1).tokens,
    peak: tiles.reduce((a, b) => (b.tokens > a.tokens ? b : a)),
    providers: [...providers].sort((a, b) => b[1] - a[1]),
  };
}

/** Rounded 10px tiles as one path: a 6px square with a 4px round outline. */
const tilesPath = (spots, fill, opacity = 1) =>
  spots.length === 0
    ? ""
    : `<path fill='${fill}' stroke='${fill}' stroke-width='4' stroke-linejoin='round' opacity='${opacity}' d='${spots
        .map(([x, y]) => `M${x + 2} ${y + 2}h6v6h-6z`)
        .join("")}'/>`;

function board(usage, colors, ramp, drivers) {
  const fills = [[colors.muted, 0.18], ...ramp.map((color) => [color])];
  const draw = (spots) => fills.map((fill, level) => tilesPath(spots.filter((s) => s[2] === level), ...fill)).join("");
  let body = "";

  const stats = [
    [compact.format(usage.total), "tokens in 12 months"],
    [compact.format(usage.today), "today"],
    [compact.format(usage.peak.tokens), `busiest day, ${date.format(usage.peak.at)}`],
    [plural(usage.streak.length), "current streak"],
    [plural(usage.longest.length), "longest streak"],
  ];
  stats.forEach(([value, label], i) => {
    const x = 16 + i * STAT_WIDTH;
    body += text(x, 28, value, colors.text, "font-size='16' font-weight='600'") + text(x, 45, label, colors.muted);
  });

  let labelled = -3;
  let last = "";
  const spots = usage.tiles.map(({ at, level }, i) => {
    const week = Math.floor(i / 7);
    const name = month.format(at);
    if (i % 7 === 0 && name !== last) {
      // The first week can belong to a month that is nearly over, whose name would run into the next one.
      const crowded = week === 0 && month.format(at + 14 * DAY_MS) !== name;
      if (!crowded && week - labelled >= 3 && week < WEEKS - 1) {
        body += text(LEFT + week * PITCH, TOP - 7, name, colors.muted);
        labelled = week;
      }
      last = name;
    }
    return [LEFT + week * PITCH, TOP + (i % 7) * PITCH, level];
  });
  for (const [row, name] of [[1, "Mon"], [3, "Wed"], [5, "Fri"]]) body += text(16, TOP + row * PITCH + 9, name, colors.muted);
  body += draw(spots);

  const y = TOP + 7 * PITCH + FOOT - 28;
  const legend = WIDTH - 16 - 128;
  body += text(legend + 27, y + 11, "Less", colors.muted, END) + text(WIDTH - 16, y + 11, "More", colors.muted, END);
  body += draw(fills.map((_, level) => [legend + 34 + level * PITCH, y + 2, level]));
  const drawn = new Set();
  let x = 16;
  for (const [id, tokens] of usage.providers) {
    // The usage report leaves out the "Agent" that some of the names in the limits end with.
    const driver = drivers.includes(`${id}Agent`) ? `${id}Agent` : id;
    const provider = { driver, name: nameOf(id) };
    const label = `${provider.name} ${compact.format(tokens)}`;
    const width = 20 + Math.ceil(label.length * CHAR) + 14;
    if (x + width > legend) break;
    body += icon(x, y, provider, colors, drawn) + text(x + 20, y + 11, label, colors.text);
    x += width;
  }
  return image(WIDTH, y + 28, body);
}

function button(usage, colors, ramp, height) {
  const glyph = [[0, 0, 1], [5, 0, 3], [10, 0, 0], [0, 5, 0], [5, 5, 2], [10, 5, 3], [0, 10, 2], [5, 10, 1], [10, 10, 2]]
    .map(([x, y, level]) => `<rect x='${x + 11}' y='${y + 5.5}' width='4' height='4' rx='1' fill='${ramp[level]}'/>`)
    .join("");
  return image(BUTTON_WIDTH, height, glyph + text(33, 16.5, `${compact.format(usage.today)} today`, colors.text));
}

/**
 * @param {{ days?: object, models?: object }} saved Tokens by day and provider, and by day and model.
 * @param {{ now: number, colors: { light: object, dark: object }, height: number, stale: string, drivers: string[], detail?: number }} options
 *   `drivers` are the providers in the limits bar, to find the same logos. `detail` is how many days, counted
 *   back from today, split their tokens by model, and -1 leaves the tooltips out.
 */
export function renderUsage(saved, { now, colors: { light, dark }, height, stale, drivers, detail = Infinity }) {
  const usage = summarize(saved, now);
  if (usage.total === 0) return "";
  const alt = str(
    `Usage: ${compact.format(usage.today)} tokens today, ${compact.format(usage.total)} in 12 months, ${plural(usage.streak.length)} in a row`,
  );
  const on = ({ at }) => `on ${weekday.format(at)}`;
  const during = (days) => (days.length > 1 ? `from ${date.format(days[0].at)} to ${date.format(days.at(-1).at)}` : days.map(on).join());
  // In the order of the numbers on the board.
  const stats = [
    { days: usage.tiles, when: "in 12 months" },
    { days: usage.tiles.slice(-1), when: on(usage.tiles.at(-1)) },
    { days: [usage.peak], when: on(usage.peak) },
    { days: usage.streak, when: during(usage.streak) },
    { days: usage.longest, when: during(usage.longest) },
  ];
  const boxes = stats.map((_, i) => ({ x: 16 - 8 + i * STAT_WIDTH - (LEFT - 1), y: 9 - (TOP - 1), width: STAT_WIDTH - 8, height: 44 }));
  // One pixel for the board's border, and one because a tile is two pixels smaller than its cell.
  const hover = detail < 0 ? "" : renderHover(usage.tiles, stats, { pitch: PITCH, right: 8 + 1 + PAD + 1, bottom: height + FOOT + 1, recent: detail, compact, boxes });
  return `@media (min-width: ${MIN_WIDTH}px) {
html::after, html::before { position: fixed; right: 0; box-sizing: border-box; line-height: 0; user-select: none; cursor: default; border: 0 solid var(--border); }
html::after {
  content: ${button(usage, light, RAMP.light, height - 1)} / ${alt};
  bottom: 0; z-index: 41; width: ${BUTTON_WIDTH}px; height: ${height}px; border-width: 1px 0 0 1px; overflow: hidden;
  background: var(--app-theme-sidebar, var(--background)); animation: ${stale} 1s 300s forwards;
}
html.dark::after { content: ${button(usage, dark, RAMP.dark, height - 1)} / ${alt}; }
html::before {
  content: ${board(usage, light, RAMP.light, drivers)} / ""; display: none; right: 8px; bottom: ${height - 1}px; z-index: 42;
  border-width: 1px; border-radius: 10px; background: var(--popover); box-shadow: 0 8px 28px rgb(0 0 0 / .28);
}
html.dark::before { content: ${board(usage, dark, RAMP.dark, drivers)} / ""; }
html:hover:not(:has(> body:hover))::before { display: block; }
${hover}}
`;
}
