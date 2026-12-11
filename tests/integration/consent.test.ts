import { describe, expect, it } from "vitest";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDashboard } from "@/server/care/dashboard";
import { getDb, schema } from "@/server/db";
import { getCareSummary } from "@/server/care/summary";
import { localDate } from "@/server/care/time";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function pairedDemo() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { demo, caregiver, elder };
}

describe("consent gates caregiver access to care records", () => {
  it("blocks the caregiver before the elder consents", async () => {
    const { caregiver } = await pairedDemo();
    await expect(getCareSummary(caregiver)).rejects.toMatchObject({ status: 403, code: "consent_required" });
  });

  it("allows the caregiver after consent, and blocks again after revocation", async () => {
    const { caregiver, elder } = await pairedDemo();
    await setConsent(elder, true);
    const summary = await getCareSummary(caregiver);
    expect(summary.medications.map((m) => m.name).sort()).toEqual(["Amlodipine (synthetic)", "Metformin (synthetic)"]);
    expect(summary.medications.find((m) => m.name.startsWith("Amlodipine"))?.aliases).toContain("BP tablet");
    await setConsent(elder, false);
    await expect(getCareSummary(caregiver)).rejects.toMatchObject({ code: "consent_required" });
  });

  it("granting twice keeps a single active consent", async () => {
    const { caregiver, elder } = await pairedDemo();
    await setConsent(elder, true);
    await setConsent(elder, true);
    await expect(getCareSummary(caregiver)).resolves.toBeTruthy();
  });

  it("only the elder can grant consent", async () => {
    const { caregiver } = await pairedDemo();
    await expect(setConsent(caregiver, true)).rejects.toMatchObject({ status: 403 });
  });

  it("the elder can always read their own records", async () => {
    const { elder } = await pairedDemo();
    await expect(getCareSummary(elder)).resolves.toBeTruthy();
  });

  it("consent in one household does not open another", async () => {
    const one = await pairedDemo();
    const two = await pairedDemo();
    await setConsent(one.elder, true);
    await expect(getCareSummary(two.caregiver)).rejects.toMatchObject({ code: "consent_required" });
    const summary = await getCareSummary(one.caregiver);
    expect(summary.householdId).toBe(one.demo.householdId);
  });

  it("a note made while sharing was withdrawn stays hidden after sharing is restored (needs Postgres)", async () => {
    const { caregiver, elder, demo } = await pairedDemo();
    const row = (label: string) => ({ householdId: demo.householdId, elderId: elder.userId, kind: "mood" as const, label, elderWords: label, localDate: localDate(new Date(), "Asia/Kolkata") }); // the household's own day (the dashboard filters on it), not the UTC date
    await setConsent(elder, true);
    await getDb().insert(schema.wellnessEvents).values(row("before withdrawal"));
    await new Promise((r) => setTimeout(r, 20));
    await setConsent(elder, false);
    await new Promise((r) => setTimeout(r, 20));
    await getDb().insert(schema.wellnessEvents).values(row("while withdrawn"));
    await new Promise((r) => setTimeout(r, 20));
    await setConsent(elder, true);
    await new Promise((r) => setTimeout(r, 20));
    await getDb().insert(schema.wellnessEvents).values(row("after restore"));
    const labels = (await getDashboard(caregiver)).wellness!.map((w) => w.label);
    expect(labels).toContain("before withdrawal");
    expect(labels).toContain("after restore");
    expect(labels).not.toContain("while withdrawn");
  });
});
