import { describe, expect, it, vi } from "vitest";

const calls: string[] = [];
vi.mock("@/server/proactive/scheduler", () => ({
  materializePrompts: async () => { calls.push("materialize"); throw new Error("reminder table broke"); },
  settlePrompts: async () => { calls.push("settle"); return 0; },
}));
vi.mock("@/server/alerts/service", () => ({
  escalateDue: async () => { calls.push("escalate"); return { escalated: 0, unreached: 0 }; },
  dispatchDue: async () => { calls.push("dispatch"); return { sent: 0 }; },
}));
vi.mock("@/server/alerts/telephony", () => ({ telephonyFromEnv: () => ({}) }));

describe("a failing reminder step never stops alert escalation or sending", () => {
  it("runs every step, then reports the first error", async () => {
    const { runTick, schedulerStatus } = await import("@/server/proactive/tick");
    await expect(runTick({ now: new Date("2026-11-28T04:00:00Z") })).rejects.toThrow("reminder table broke");
    expect(calls).toEqual(["materialize", "settle", "escalate", "dispatch"]);
    expect(schedulerStatus().lastError).toBe("reminder table broke");
  });
});
