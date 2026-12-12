import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const block = (selector: string) => {
  const start = css.indexOf(selector + " {");
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6});/g)].map((m) => [m[1], m[2]]));
};
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Every foreground/background pair the stylesheet actually combines. WCAG 2.2 AA body text needs 4.5.
const PAIRS: [string, string][] = [
  ["ink", "paper"], ["ink", "surface"], ["ink", "surface-2"], ["ink", "accent-soft"], ["ink", "live-bg"],
  ["ink-soft", "paper"], ["ink-soft", "surface"], ["ink-soft", "surface-2"], ["ink-soft", "accent-soft"],
  ["accent-text", "paper"], ["accent-text", "surface"], ["accent-text", "surface-2"],
  ["on-accent", "accent"], ["on-accent", "accent-hover"],
  ["on-strong", "danger"], ["on-strong", "alert"], ["on-strong", "summary-from"], ["on-strong", "summary-to"],
  ["chip-ink", "chip-bg"], ["ok-ink", "ok-bg"], ["warn-ink", "warn-bg"], ["bad-ink", "bad-bg"], ["note-ink", "note-bg"],
  ["bad-ink", "surface"], ["warn-ink", "surface"], ["bad-ink", "paper"],
];

describe("theme contrast (WCAG 2.2 AA, 4.5:1 for text)", () => {
  const light = block(":root");
  const dark = { ...light, ...block('html[data-theme="dark"]') };
  for (const [name, t] of [["dark", dark], ["light", light]] as const) {
    it(`every text pair in the ${name} theme is at least 4.5:1`, () => {
      const low = PAIRS.map(([f, b]) => ({ f, b, r: contrast(t[f], t[b]) })).filter((x) => x.r < 4.5);
      expect(low).toEqual([]);
    });
  }
  it("the default theme is cool daylight with deep navy text on a pale sky-blue ground", () => {
    expect(light.paper.toLowerCase()).toBe("#f7fbfe");
    expect(light.ink.toLowerCase()).toBe("#183047");
    expect(contrast(light.ink, light.paper)).toBeGreaterThan(12);
  });
  it("the night theme (elder voice surface, optional family dark mode) is deep navy with near-white text", () => {
    expect(dark.paper.toLowerCase()).toBe("#101c28");
    expect(contrast(dark.ink, dark.paper)).toBeGreaterThan(15);
  });
  it("the Tailwind classes still used in dark are remapped to readable shades", () => {
    const m = Object.fromEntries([...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6});/g)].map((x) => [x[1], x[2]]));
    for (const [f, b] of [["stone-700", "surface"], ["stone-600", "surface"], ["stone-700", "paper"], ["red-900", "red-50"], ["amber-950", "amber-50"], ["amber-900", "amber-50"], ["stone-800", "stone-100"], ["indigo-100", "indigo-50"]] as const) {
      const fg = m[f] ?? (f === "indigo-100" ? "#e0e7ff" : undefined);
      const bg = m[b] ?? dark[b];
      expect(contrast(fg!, bg), `${f} on ${b}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
