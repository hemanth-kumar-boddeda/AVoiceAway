import { describe, expect, it } from "vitest";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getCareSummary } from "@/server/care/summary";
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
});
