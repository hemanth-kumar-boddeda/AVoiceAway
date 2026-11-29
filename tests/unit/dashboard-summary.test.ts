import { describe, expect, it } from "vitest";
import { buildSummary, type MedicationDay, type WellnessItem } from "@/server/care/dashboard";

const slot = (over: Partial<MedicationDay["slots"][number]> = {}): MedicationDay["slots"][number] => ({ slot: "morning", dueTime: "08:00", state: "no_report", reportedAt: null, timeText: null, history: [], ...over });
const med = (name: string, slots = [slot()]): MedicationDay => ({ id: name, name, fullName: name, slots });
const well = (kind: WellnessItem["kind"], label: string): WellnessItem => ({ id: label, kind, label, at: "2026-11-28T03:00:00Z", timeText: "8:30 am" });
const base = { name: "Lakshmi", date: "2026-11-28", today: "2026-11-28" };
const text = (s: string[]) => s.join(" ");

describe("buildSummary stays grounded", () => {
  it("states reports as what the elder said, with times, and says nothing about a missing report except that none exists", () => {
    const s = buildSummary({ ...base, medications: [med("BP tablet", [slot({ state: "reported_taken", timeText: "8:12 am" })]), med("sugar tablet", [slot({ state: "no_report" }), slot({ slot: "night", dueTime: "20:30" })])], wellness: [] });
    expect(s[0]).toBe("Lakshmi said they took it in the morning (8:12 am) for the BP tablet.");
    expect(text(s)).toContain("No report today for: sugar tablet (morning), sugar tablet (night).");
    expect(text(s)).not.toMatch(/missed|forgot|skipped|failed/i);
  });
  it("shows reported non-intake as reported non-intake", () => {
    const s = buildSummary({ ...base, medications: [med("BP tablet", [slot({ state: "reported_not_taken", timeText: "9:05 am" })])], wellness: [] });
    expect(s[0]).toBe("Lakshmi said they did not take it in the morning (9:05 am) for the BP tablet.");
  });
  it("describes a correction with both entries", () => {
    const s = buildSummary({ ...base, medications: [med("BP tablet", [slot({ state: "reported_not_taken", timeText: "9:05 am", history: [{ status: "taken", reportedAt: "x", timeText: "8:12 am", replacedAt: "y", replacedTimeText: "9:05 am" }] })])], wellness: [] });
    expect(text(s)).toContain("was corrected: first taken (8:12 am), then not taken (9:05 am).");
  });
  it("lists what was mentioned by kind, in the elder's own words, with no interpretation", () => {
    const s = buildSummary({ ...base, medications: [], wellness: [well("symptom", "తలనొప్పి"), well("meal", "two idlis"), well("mood", "अच्छा लगा"), well("sleep", "slept badly")] });
    expect(text(s)).toContain("Symptoms mentioned: తలనొప్పి.");
    expect(text(s)).toContain("Meals mentioned: two idlis.");
    expect(text(s)).toContain("Mood mentioned: अच्छा लगा.");
    expect(text(s)).toContain("Sleep mentioned: slept badly.");
  });
  it("an empty day says so, and every summary ends with the limits", () => {
    const s = buildSummary({ ...base, medications: [], wellness: [] });
    expect(s[0]).toBe("Nothing has been reported today.");
    expect(s.at(-1)).toBe("This is only what Lakshmi told AVoiceAway. It is not checked, and it cannot tell you whether they are safe or well.");
    expect(buildSummary({ ...base, date: "2026-11-27", medications: [], wellness: [] })[0]).toBe("Nothing has been reported yesterday.");
  });
  it("hidden categories are named as not shared, not as empty", () => {
    const s = buildSummary({ ...base, medications: null, wellness: null });
    expect(text(s)).toContain("Medicine reports are not being shared with family.");
    expect(text(s)).toContain("Wellness notes are not being shared with family.");
    expect(text(s)).not.toContain("Nothing has been reported");
  });
  it("never concludes a condition, a feeling or that the person is fine", () => {
    const s = text(buildSummary({ ...base, medications: [med("BP tablet", [slot({ state: "reported_taken", timeText: "8:12 am" })])], wellness: [well("symptom", "headache"), well("mood", "happy")] }).slice(0, -1)); // the closing limits sentence says what it cannot tell
    expect(s).not.toMatch(/(is|are|seems|appears|looks|sounds|feeling|doing)\s+(fine|well|ok|okay|safe|happy|sad|good|better|worse|healthy|unwell|ill)/i);
    expect(s).not.toMatch(/\b(she|he|her|his)\b/i); // no gendered pronouns for the elder
  });
});
