import { describe, expect, it } from "vitest";
import { initialScene, isScene, sceneForStep, sceneForTurn, SCENES } from "@/lib/scene";
import { laneOfPath, laneOfRequest } from "@/server/auth/cookies";
import { describeEvent } from "@/server/experience";

const row = (type: string, payload: unknown = {}) => ({ id: 1, type, createdAt: new Date("2026-11-29T10:00:00Z"), payload });

describe("scene model", () => {
  it("has twelve scenes and maps every setup step", () => {
    expect(SCENES).toHaveLength(12);
    expect(sceneForStep(null)).toBe("welcome");
    expect(sceneForStep("language")).toBe("welcome");
    expect(sceneForStep("name_confirm")).toBe("name");
    expect(sceneForStep("age")).toBe("age");
    expect(sceneForStep("interest")).toBe("world");
    expect(sceneForStep("meds_slot")).toBe("medicines");
    expect(sceneForStep("family")).toBe("family");
    expect(sceneForStep("sharing")).toBe("privacy");
  });

  it("decides scenes from real events only", () => {
    expect(sceneForTurn({ emergency: true, onboarding: { next: "age" } })).toBe("help");
    expect(sceneForTurn({ onboarding: { next: "age" } })).toBe("age");
    expect(sceneForTurn({ onboarding: { next: null } })).toBe("companion");
    expect(sceneForTurn({ myDay: true })).toBe("day");
    expect(sceneForTurn({ low: true })).toBe("listening");
    expect(initialScene({ onboarded: true })).toBe("day");
    expect(initialScene({ onboarded: false, step: "meds" })).toBe("medicines");
    expect(isScene("help")).toBe(true);
    expect(isScene("nope")).toBe(false);
  });
});

describe("role lanes", () => {
  it("keeps elder and caregiver paths apart", () => {
    expect(laneOfPath("/elder")).toBe("elder");
    expect(laneOfPath("/api/voice/turn")).toBe("elder");
    expect(laneOfPath("/caregiver")).toBe("caregiver");
    expect(laneOfPath("/api/health")).toBeNull();
    expect(laneOfRequest("/api/care/medicines", "http://x/caregiver")).toBe("caregiver");
    expect(laneOfRequest("/api/alerts", "http://x/elder")).toBe("elder");
  });
});

describe("care intelligence feed", () => {
  it("never carries spoken words and marks self-reports as not verified", () => {
    const items = describeEvent(row("care.medication_reported", { transcript: "I took my tablet" }));
    expect(JSON.stringify(items)).not.toContain("took my tablet");
    expect(items[0].title).toContain("not verified");
  });

  it("shows an unverified draft that needs a caregiver", () => {
    const items = describeEvent(row("medication.draft_created"));
    expect(items.map((i) => i.title)).toEqual(["Medicine draft created (unverified, no reminders yet)", "Caregiver verification required"]);
  });

  it("does not claim help is coming when a family acknowledges", () => {
    expect(describeEvent(row("alert.acknowledged"))[0].title).toContain("not proof help has arrived");
  });

  it("lights stages from a voice turn", () => {
    const stages = describeEvent(row("voice.turn", { language: "te-IN", step: "name_confirm", next: "age", urgent: false })).map((i) => i.stage);
    expect(stages).toEqual(["listen", "understand", "record", "confirm", "respond"]);
    expect(describeEvent(row("something.unknown"))).toEqual([]);
  });
});
