import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDashboard } from "@/server/care/dashboard";
import { getMyDay, recordCheckin } from "@/server/care/my-day";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// 04:30 UTC = 10:00 in Asia/Kolkata: the 08:00 and 08:30 doses are past, the 20:30 one is later today.
const NOW = new Date("2026-11-28T04:30:00Z");

async function paired() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { caregiver, elder };
}

describe("My Day", () => {
  it("lists today's schedule from stored data, never says 'missed', and separates 'later' from 'not told yet'", async () => {
    const { elder } = await paired();
    const day = await getMyDay(elder, NOW);
    expect(day.date).toBe("2026-11-28");
    expect(day.slots.map((s) => [s.dueTime, s.state])).toEqual([
      ["08:00", "not_told_yet"],
      ["08:30", "not_told_yet"],
      ["20:30", "later"],
    ]);
    expect(JSON.stringify(day)).not.toMatch(/missed/i);
  });

  it("shows what the elder said they took", async () => {
    const { elder } = await paired();
    const [med] = await getDb().select().from(schema.medications).where(and(eq(schema.medications.householdId, elder.householdId), eq(schema.medications.name, "Amlodipine (synthetic)")));
    await getDb().insert(schema.medicationReports).values({ householdId: elder.householdId, elderId: elder.userId, medicationId: med.id, slot: "morning", localDate: "2026-11-28", status: "taken", source: "elder_voice", reportedAt: NOW, excerpt: "x" });
    const day = await getMyDay(elder, NOW);
    expect(day.slots.find((s) => s.medication === "BP tablet")?.state).toBe("reported_taken");
  });

  it("a wellbeing tap is recorded once per feeling per day, stores only a fixed label, and reaches the caregiver through the existing sharing rules", async () => {
    const { caregiver, elder } = await paired();
    await setConsent(elder, true);
    expect(await recordCheckin(elder, "tired", NOW)).toEqual({ recorded: true });
    expect(await recordCheckin(elder, "tired", NOW)).toEqual({ recorded: false });
    expect((await getMyDay(elder, NOW)).feeling).toBe("tired");
    const rows = await getDb().select().from(schema.wellnessEvents).where(eq(schema.wellnessEvents.householdId, elder.householdId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: "feeling tired", elderWords: "(tapped on My Day)", kind: "mood" });
    const dash = await getDashboard(caregiver, { date: "2026-11-28" }, NOW);
    expect(dash.wellness?.map((x) => x.label)).toEqual(["feeling tired"]);
  });

  it("is for the elder only, and another household never appears", async () => {
    const a = await paired();
    const b = await paired();
    await expect(getMyDay(a.caregiver, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(recordCheckin(a.caregiver, "good", NOW)).rejects.toMatchObject({ status: 403 });
    await recordCheckin(b.elder, "unwell", NOW);
    expect((await getMyDay(a.elder, NOW)).feeling).toBeNull();
  });
});
