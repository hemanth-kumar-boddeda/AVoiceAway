import { describe, expect, it } from "vitest";
import { isWithheld, withheldWindows } from "@/server/consent";

const M = "share_care_records_with_caregivers";
const d = (n: number) => new Date(2026, 11, 10, 0, n);

describe("records made while sharing was off stay private", () => {
  it("hides the gap between withdrawal and restore, even after sharing is back", () => {
    const rows = [
      { kind: M, grantedAt: d(0), revokedAt: d(10) },
      { kind: M, grantedAt: d(20), revokedAt: null },
    ];
    const w = withheldWindows(rows, "wellness");
    expect(isWithheld(d(5), w)).toBe(false);
    expect(isWithheld(d(15), w)).toBe(true);
    expect(isWithheld(d(25), w)).toBe(false);
    expect(isWithheld(d(-5), w)).toBe(true); // before first grant
  });
  it("a hidden kind stays private after it is shared again; the other kind is unaffected", () => {
    const rows = [
      { kind: M, grantedAt: d(0), revokedAt: null },
      { kind: "hide:wellness", grantedAt: d(10), revokedAt: d(20) },
    ];
    expect(isWithheld(d(15), withheldWindows(rows, "wellness"))).toBe(true);
    expect(isWithheld(d(25), withheldWindows(rows, "wellness"))).toBe(false);
    expect(isWithheld(d(15), withheldWindows(rows, "medication"))).toBe(false);
  });
  it("withdrawn and never restored hides everything after withdrawal", () => {
    const w = withheldWindows([{ kind: M, grantedAt: d(0), revokedAt: d(10) }], "medication");
    expect(isWithheld(d(50), w)).toBe(true);
  });
});

describe("repeated withdrawal and restore cycles", () => {
  const rows = [
    { kind: M, grantedAt: d(0), revokedAt: d(10) },
    { kind: M, grantedAt: d(20), revokedAt: d(30) },
    { kind: M, grantedAt: d(40), revokedAt: null },
    { kind: "hide:medication", grantedAt: d(45), revokedAt: d(50) },
    { kind: "hide:medication", grantedAt: d(55), revokedAt: null },
  ];
  const visible = (cat: "medication" | "wellness", n: number) => !isWithheld(d(n), withheldWindows(rows, cat));
  it("every gap stays private, every shared period stays visible, in any order of rows", () => {
    expect([5, 25, 41, 52, 60].map((n) => visible("wellness", n))).toEqual([true, true, true, true, true]);
    expect([-1, 15, 35].map((n) => visible("wellness", n))).toEqual([false, false, false]);
    const shuffled = [...rows].reverse();
    expect(isWithheld(d(15), withheldWindows(shuffled, "wellness"))).toBe(true);
    expect(isWithheld(d(25), withheldWindows(shuffled, "wellness"))).toBe(false);
  });
  it("category hides stack on top of the master gaps and never leak into the other category", () => {
    expect([47, 52, 56, 60].map((n) => visible("medication", n))).toEqual([false, true, false, false]);
    expect([47, 56].map((n) => visible("wellness", n))).toEqual([true, true]);
  });
  it("the instant of withdrawal is private; the instant of restore is visible", () => {
    const w = withheldWindows([{ kind: M, grantedAt: d(0), revokedAt: d(10) }, { kind: M, grantedAt: d(20), revokedAt: null }], null);
    expect(isWithheld(d(10), w)).toBe(true);
    expect(isWithheld(d(20), w)).toBe(false);
  });
});

import { reportWithheld } from "@/server/consent";
describe("a medicine said before a withdrawal but confirmed during it", () => {
  const w = withheldWindows([{ kind: M, grantedAt: d(0), revokedAt: d(10) }, { kind: M, grantedAt: d(20), revokedAt: null }], "medication");
  it("stays private after sharing is restored", () => {
    expect(reportWithheld(d(5), d(15), w)).toBe(true); // said while shared, written while withdrawn
    expect(reportWithheld(d(15), d(25), w)).toBe(true); // said while withdrawn, confirmed after restore
    expect(reportWithheld(d(5), d(8), w)).toBe(false);
    expect(reportWithheld(d(25), undefined, w)).toBe(false);
  });
});
