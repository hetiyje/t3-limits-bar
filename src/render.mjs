// Turns provider limits into CSS. A theme cannot add elements, so the bar is body::after and the
// details card is body::before. Each is one inline SVG: Chromium lays out mixed `content` as a
// single line of text, which leaves no control over spacing.
import { CRITICAL_AT, WARN_AT, tightest } from "./limits.mjs";

export const BAR_HEIGHT = 26;
const MIN_WIDTH = 640;
const CHAR = 6.1; // Average advance at 11px. Only used to space slots, so it errs wide.
const FONT = "Inter,'Segoe UI Variable Text','Segoe UI',system-ui,sans-serif";
const LEVEL_COLORS = {
  light: { ok: "#2f9e6e", warn: "#d97706", critical: "#dc2626" },
  dark: { ok: "#3fb27f", warn: "#f59e0b", critical: "#ef4444" },
};

export const level = (used) => (used >= CRITICAL_AT ? "critical" : used >= WARN_AT ? "warn" : "ok");

const xml = (text) =>
  String(text)
    .replace(/[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]/g, "")
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** CSS string. Escapes all but plain characters, since provider names are user text. */
export const str = (text) =>
  `"${Array.from(String(text), (c) => (/[A-Za-z0-9 %.,:-]/.test(c) ? c : `\\${c.codePointAt(0).toString(16)} `)).join("")}"`;

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const image = (width, height, body) => {
  const source = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' font-family="${FONT}" font-size='11'>${body}</svg>`;
  return `url("data:image/svg+xml,${source.replace(/[%#"\\\n]|[^\x20-\x7e]/gu, encodeURIComponent)}")`;
};

const text = (x, y, value, fill, extra = "") => `<text x='${x}' y='${y}' fill='${fill}' ${extra}>${xml(value)}</text>`;
const END = "text-anchor='end'";

function meter(x, y, width, height, percent, colors, used) {
  const fill = percent <= 0 ? 0 : Math.max(height, (width * percent) / 100);
  const rect = (w, color, opacity) =>
    `<rect x='${x}' y='${y}' width='${w}' height='${height}' rx='${height / 2}' fill='${color}' fill-opacity='${opacity}'/>`;
  return rect(width, colors.muted, 0.28) + rect(+fill.toFixed(1), colors[level(used)], 1);
}

const warning = (x, y, color) =>
  `<g transform='translate(${x} ${y})'><path d='M5.5 .5 10.8 10H.2Z' fill='${color}'/><path d='M5.5 3.6v3M5.5 7.6v1.1' stroke='#fff' stroke-width='1.2'/></g>`;

const RAYS = Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5;
  const at = (r) => `${(7 + r * Math.cos(a)).toFixed(1)} ${(7 + r * Math.sin(a)).toFixed(1)}`;
  return `M${at(1.2)}L${at(6)}`;
}).join("");

function icon(x, y, { driver, name }, colors) {
  const line = `fill='none' stroke='${colors.text}' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'`;
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase() ?? "?";
  const glyph =
    {
      burst: `<path d='${RAYS}' stroke='#d97757' stroke-width='1.5' stroke-linecap='round'/>`,
      codex: `<rect x='1' y='1.5' width='12' height='11' rx='3' ${line}/><path d='m4 5 2 2-2 2M7.5 9H10' ${line}/>`,
      cursor: `<path d='M7 1 12.2 4v6L7 13 1.8 10V4ZM1.8 4 7 7l5.2-3M7 7v6' ${line}/>`,
    }[driver.endsWith("Agent") ? "burst" : driver] ??
    `<rect width='14' height='14' rx='4' fill='#7c7c85'/><text x='7' y='10.4' text-anchor='middle' font-weight='700' font-size='9.5' fill='#fff'>${xml(letter)}</text>`;
  return `<g transform='translate(${x} ${y})'>${glyph}</g>`;
}

export function duration(ms) {
  if (ms <= 0) return "now";
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  return h > 0 ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

const shown = (window, options) => Math.round(options.showUsed ? window.used : 100 - window.used);
const untilReset = (window, options) => (window.resetsAt === null ? "" : duration(window.resetsAt - options.now));

/** Slots have fixed widths, so numbers do not shift as they tick. */
function bar(providers, options, colors, compact) {
  let x = 12;
  let body = "";
  providers.forEach((provider, index) => {
    if (index > 0) {
      body += `<path d='M${x} 7v11' stroke='${colors.muted}' stroke-opacity='.4'/>`;
      x += 12;
    }
    body += icon(x, 5.5, provider, colors);
    x += 21;
    for (const window of compact ? [tightest(provider)] : provider.windows) {
      const percent = shown(window, options);
      const reset = untilReset(window, options);
      const alert = level(window.used) !== "ok";
      if (!compact) {
        const label = clip(window.label, 16);
        body += text(x, 16.5, label, colors.muted);
        x += Math.ceil(label.length * CHAR) + 6;
      }
      body += meter(x, 10.5, 36, 5, percent, colors, window.used);
      x += 42;
      if (alert) {
        body += warning(x, 7.5, colors[level(window.used)]);
        x += 15;
      }
      body += text(x + 28, 16.5, `${percent}%`, alert ? colors[level(window.used)] : colors.text, END);
      x += 34;
      if (reset) {
        body += text(x, 16.5, reset, colors.muted);
        x += 44;
      }
      x += 10;
    }
  });
  return { width: Math.ceil(x), css: image(Math.ceil(x), BAR_HEIGHT - 1, body) };
}

const clock = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function card(providers, options, colors) {
  const width = 408;
  const word = options.showUsed ? "used" : "left";
  let y = 12;
  let body = "";
  providers.forEach((provider, index) => {
    if (index > 0) {
      body += `<path d='M14 ${y + 0.5}H${width - 14}' stroke='${colors.border}'/>`;
      y += 12;
    }
    body += icon(14, y, provider, colors);
    body +=
      `<text x='35' y='${y + 11}' font-size='12' font-weight='600' fill='${colors.text}'>${xml(clip(provider.name, 24))}` +
      `<tspan dx='7' font-size='11' font-weight='400' fill='${colors.muted}'>${xml(clip(provider.plan, 24))}</tspan></text>`;
    if (provider.checkedAt !== null) body += text(width - 14, y + 11, `Checked ${clock(provider.checkedAt)}`, colors.muted, END);
    y += 23;
    for (const window of provider.windows) {
      const percent = shown(window, options);
      const reset = untilReset(window, options);
      const alert = level(window.used) !== "ok";
      if (alert) body += warning(16, y + 1.5, colors[level(window.used)]);
      body += text(35, y + 11, clip(window.label, 14), colors.muted);
      body += meter(120, y + 4.5, 110, 6, percent, colors, window.used);
      body += text(290, y + 11, `${percent}% ${word}`, alert ? colors[level(window.used)] : colors.text, END);
      if (reset) body += text(width - 14, y + 11, reset === "now" ? "Resetting now" : `Resets in ${reset}`, colors.muted, END);
      y += 20;
    }
    if (provider.resetCredits > 0) {
      body += text(35, y + 11, `${provider.resetCredits} saved reset${provider.resetCredits > 1 ? "s" : ""} available`, colors.muted);
      y += 20;
    }
    y += 5;
  });
  return image(width, y + 4, body);
}

/** Bar colours for each appearance, read from the theme the bar sits on. */
export function appearances(base) {
  const pick = (name) => {
    const colors = (name === base.appearance ? base.colors : base.variants?.[name]) ?? {};
    const fallback = name === "dark" ? { text: "#f5f5f5", muted: "#a3a3a3", border: "#2a2a2a" } : { text: "#27272a", muted: "#71717b", border: "#e4e4e7" };
    return {
      ...LEVEL_COLORS[name],
      text: colors.sidebarForeground ?? colors.text ?? fallback.text,
      muted: colors.sidebarMutedForeground ?? colors.textMuted ?? fallback.muted,
      border: colors.border ?? fallback.border,
    };
  };
  return { light: pick("light"), dark: pick("dark") };
}

function summary(providers, options) {
  const word = options.showUsed ? "used" : "left";
  return providers
    .map((p) => `${p.name}: ${p.windows.map((w) => `${w.label} ${shown(w, options)}% ${word}`).join(", ")}`)
    .join(". ");
}

/**
 * @param {ReturnType<import("./limits.mjs").toProvider>[]} providers
 * @param {{ showUsed: boolean, now: number, colors: ReturnType<typeof appearances>, revision?: number }} options
 */
export function renderCss(providers, options) {
  if (providers.length === 0) return "";
  const { light, dark } = options.colors;
  const alt = str(summary(providers, options));
  const fullLight = bar(providers, options, light, false);
  const fullDark = bar(providers, options, dark, false);
  // A new keyframes name restarts the timer on each update. If the updater stops, the bar fades.
  const stale = `t3-limits-stale-${options.revision ?? 0}`;
  return `@media (min-width: ${MIN_WIDTH}px) {
#root { height: calc(100% - ${BAR_HEIGHT}px) !important; }
/* max-height, since the app sets some of these heights as layered !important, which wins over ours. */
#root :is([data-slot="sidebar-wrapper"], .h-dvh, .h-svh) { max-height: calc(100dvh - ${BAR_HEIGHT}px) !important; }
#root .min-h-svh { min-height: calc(100svh - ${BAR_HEIGHT}px) !important; }
body::after, body::before { position: fixed; box-sizing: border-box; line-height: 0; user-select: none; cursor: default; border: 0 solid var(--border); }
body::after {
  content: ${bar(providers, options, light, true).css} / ${alt};
  inset: auto 0 0 0; z-index: 40; height: ${BAR_HEIGHT}px; border-top-width: 1px; overflow: hidden; white-space: nowrap;
  background: var(--app-theme-sidebar, var(--background)); animation: ${stale} 1s 300s forwards;
}
.dark body::after { content: ${bar(providers, options, dark, true).css} / ${alt}; }
body::before {
  content: ${card(providers, options, light)} / ""; display: none; left: 8px; bottom: ${BAR_HEIGHT - 1}px; z-index: 41;
  border-width: 1px; border-radius: 10px; background: var(--popover); box-shadow: 0 8px 28px rgb(0 0 0 / .28);
}
.dark body::before { content: ${card(providers, options, dark)} / ""; }
body:hover:not(:has(> :hover))::before { display: block; }
@keyframes ${stale} { to { opacity: .4; } }
}
@media (min-width: ${Math.max(MIN_WIDTH, fullLight.width)}px) {
body::after { content: ${fullLight.css} / ${alt}; }
.dark body::after { content: ${fullDark.css} / ${alt}; }
}
`;
}
