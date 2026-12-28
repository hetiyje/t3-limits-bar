// Helpers for the inline SVG images that the bar and its cards are made of.
import { ICONS } from "./icons.mjs";

export const CHAR = 6.1; // Average advance at 11px. Only used to space slots, so it errs wide.
const FONT = "Inter,'Segoe UI Variable Text','Segoe UI',system-ui,sans-serif";

export const xml = (text) =>
  String(text)
    .replace(/[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]/g, "")
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** CSS string. Escapes all but plain characters, since provider names are user text. */
export const str = (text) =>
  `"${Array.from(String(text), (c) => (/[A-Za-z0-9 %.,:-]/.test(c) ? c : `\\${c.codePointAt(0).toString(16)} `)).join("")}"`;

export const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export const image = (width, height, body) => {
  const source = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' font-family="${FONT}" font-size='11'>${body}</svg>`;
  return `url("data:image/svg+xml,${source.replace(/[%#"\\\n]|[^\x20-\x7e]/gu, encodeURIComponent)}")`;
};

export const text = (x, y, value, fill, extra = "") => `<text x='${x}' y='${y}' fill='${fill}' ${extra}>${xml(value)}</text>`;
export const END = "text-anchor='end'";

/** Draws a logo in full once per image, then reuses it. Several accounts can share one provider. */
export function icon(x, y, { driver, name }, colors, drawn) {
  const key = driver.endsWith("Agent") ? "burst" : driver;
  if (drawn.has(key)) return `<use href='#${key}' x='${x}' y='${y}'/>`;
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase() ?? "?";
  if (Object.hasOwn(ICONS, key)) {
    drawn.add(key);
    return `<g transform='translate(${x} ${y})'><g id='${key}'>${ICONS[key](colors.text)}</g></g>`;
  }
  const glyph = `<rect width='14' height='14' rx='4' fill='#7c7c85'/><text x='7' y='10.4' text-anchor='middle' font-weight='700' font-size='9.5' fill='#fff'>${xml(letter)}</text>`;
  return `<g transform='translate(${x} ${y})'>${glyph}</g>`;
}
