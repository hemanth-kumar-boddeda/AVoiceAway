import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function firstMedication(householdId: string) {
  const db = getDb();
  const meds = await db.query.medications.findMany({ where: (m, { eq }) => eq(m.householdId, householdId) });
  return meds[0];
}

describe("migrations and constraints", () => {
  it("running migrations again is a no-op", () => {
    expect(() =>
      execFileSync(process.execPath, ["scripts/migrate.mjs"], { env: process.env, stdio: "pipe" }),
    ).not.toThrow();
  });

  it("rejects a second active report for the same medication, date and slot", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const med = await firstMedication(demo.householdId);
    const row = {
      householdId: demo.householdId,
      elderId: demo.elderId,
      medicationId: med.id,
      slot: "morning" as const,
      localDate: "2026-11-27",
      status: "taken" as const,
      source: "elder_voice" as const,
    };
    await getDb().insert(schema.medicationReports).values(row);
    await expect(getDb().insert(schema.medicationReports).values(row)).rejects.toThrow();
  });

  it("rejects a report whose elder belongs to another household", async () => {
    const a = await createSyntheticDemoHousehold({ deviceLabel: "a" });
    const b = await createSyntheticDemoHousehold({ deviceLabel: "b" });
    const medA = await firstMedication(a.householdId);
    await expect(
      getDb().insert(schema.medicationReports).values({
        householdId: a.householdId,
        elderId: b.elderId,
        medicationId: medA.id,
        slot: "morning",
        localDate: "2026-11-27",
        status: "taken",
        source: "elder_voice",
      }),
    ).rejects.toThrow();
  });

  it("scopes idempotency keys per elder, not globally", async () => {
    const a = await createSyntheticDemoHousehold({ deviceLabel: "a" });
    const b = await createSyntheticDemoHousehold({ deviceLabel: "b" });
    const turn = (h: typeof a) => ({
      householdId: h.householdId,
      elderId: h.elderId,
      role: "elder" as const,
      text: "hello",
      idempotencyKey: "same-key",
    });
    await getDb().insert(schema.conversationTurns).values(turn(a));
    await getDb().insert(schema.conversationTurns).values(turn(b));
    await expect(getDb().insert(schema.conversationTurns).values(turn(a))).rejects.toThrow();
  });

  it("allows only one elder per household", async () => {
    const a = await createSyntheticDemoHousehold({ deviceLabel: "a" });
    await expect(
      getDb().insert(schema.users).values({ householdId: a.householdId, role: "elder", displayName: "Second" }),
    ).rejects.toThrow();
  });
});
