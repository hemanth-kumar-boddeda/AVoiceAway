import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { listMemories } from "@/server/care/memory";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold, UNSET_ELDER_NAME } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const counts = async (householdId: string) => {
  const db = getDb();
  const [meds, mems, users] = await Promise.all([
    db.select().from(schema.medications).where(eq(schema.medications.householdId, householdId)),
    db.select().from(schema.elderMemories).where(eq(schema.elderMemories.householdId, householdId)),
    db.select().from(schema.users).where(eq(schema.users.householdId, householdId)),
  ]);
  return { meds, mems, users };
};

// Behaviour under test: a fresh start has nobody and nothing predefined; only the labelled sample household holds Lakshmi and her family; the two never mix.
describe("fresh start and sample family", () => {
  it("fresh is empty and unnamed; sample is populated", async () => {
    const fresh = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "fresh" });
    const sample = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "sample" });
    const f = await counts(fresh.householdId);
    const s = await counts(sample.householdId);
    expect(f.meds).toHaveLength(0);
    expect(f.mems).toHaveLength(0);
    const fElder = f.users.find((u) => u.role === "elder")!;
    expect(fElder.displayName).toBe(UNSET_ELDER_NAME);
    expect(fElder.onboardedAt).toBeNull();
    expect(JSON.stringify(f.users)).not.toMatch(/Lakshmi|Priya|Ravi/);
    expect(s.meds.length).toBeGreaterThan(0);
    expect(s.mems.map((m) => m.value)).toContain("Priya");
    expect(s.users.find((u) => u.role === "elder")!.preferredName).toBe("Lakshmi");
  });

  it("a memory or medicine added in one household never shows in another", async () => {
    const a = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "fresh" });
    const b = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "fresh" });
    const db = getDb();
    await db.insert(schema.elderMemories).values({ householdId: a.householdId, elderId: a.elderId, kind: "family", label: "son", value: "Kiran" });
    await db.insert(schema.medications).values({ householdId: a.householdId, elderId: a.elderId, name: "Zyrtec", aliases: [], doseText: "10 mg" });
    const other = await counts(b.householdId);
    expect(other.meds).toHaveLength(0);
    expect(other.mems).toHaveLength(0);
    expect(await listMemories(getDb(), b.elderId)).toEqual([]);
  });
});
