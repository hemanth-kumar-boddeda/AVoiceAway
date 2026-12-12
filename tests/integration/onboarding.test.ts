import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDashboard, getFeedVersion } from "@/server/care/dashboard";
import { hasActiveConsent, setConsent } from "@/server/consent";
import { createSyntheticDemoHousehold, UNNAMED_ELDER, UNSET_ELDER_NAME } from "@/server/demo";
import { getDb } from "@/server/db";
import { getHouseholdOverview } from "@/server/household";
import { getSetup, setSetup } from "@/server/voice/persona";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "p" })).token))!;
}

async function fresh() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "fresh" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const e = (await resolveSession((await redeemInvite({ code, deviceLabel: "p" })).token))!;
  return { caregiver, e };
}
const row = async (id: string) => (await getDb().query.users.findFirst({ where: (u, { eq }) => eq(u.id, id) }))!;

describe("preferred name from the manual form", () => {
  it("is saved like a spoken name and reaches the caregiver", async () => {
    const { caregiver, e } = await fresh();
    await setConsent(e, true);
    const before = await getFeedVersion(e.householdId);
    await setSetup(e.userId, { name: "  my name is savitri " });
    expect(await row(e.userId)).toMatchObject({ preferredName: "Savitri", displayName: "Savitri", onboardedAt: null });
    expect((await getHouseholdOverview(caregiver)).elderName).toBe("Savitri");
    expect((await getDashboard(caregiver)).elderName).toBe("Savitri");
    expect(await getFeedVersion(e.householdId)).toBeGreaterThan(before); // open dashboards re-read
  });

  it("refuses what is not a name, and a blank keeps the existing one", async () => {
    const { e } = await fresh();
    await setSetup(e.userId, { name: "లక్ష్మి" });
    for (const bad of ["12345", "call my son", "<b>x</b>", "one two three four"]) await expect(setSetup(e.userId, { name: bad })).rejects.toMatchObject({ code: "invalid_name" });
    await setSetup(e.userId, { name: "   " });
    expect((await getSetup(e.userId)).name).toBe("లక్ష్మి");
  });

  it("labels a nameless elder honestly before and after setup", async () => {
    const { caregiver, e } = await fresh();
    expect((await getHouseholdOverview(caregiver)).elderName).toBe(UNSET_ELDER_NAME);
    await setSetup(e.userId, { onboarded: true });
    expect((await getHouseholdOverview(caregiver)).elderName).toBe(UNNAMED_ELDER);
    await setConsent(e, true);
    expect((await getDashboard(caregiver)).elderName).toBe(UNNAMED_ELDER);
  });

  it("finishing setup again keeps the profile, the first finish time and the consent choice", async () => {
    const { e } = await fresh();
    await setSetup(e.userId, { language: "hi-IN", name: "Savitri", onboarded: true });
    const first = (await row(e.userId)).onboardedAt;
    expect(await hasActiveConsent(e.householdId)).toBe(false); // setup never grants sharing
    await setConsent(e, true);
    await setSetup(e.userId, { onboarded: true });
    expect(await row(e.userId)).toMatchObject({ onboardedAt: first, preferredName: "Savitri", preferredLanguage: "hi-IN" });
    expect(await hasActiveConsent(e.householdId)).toBe(true);
  });
});

describe("first-run setup", () => {
  it("starts not onboarded, saves the language, and records finished or skipped once", async () => {
    const e = await elder();
    expect((await getSetup(e.userId)).onboarded).toBe(false);
    await setSetup(e.userId, { language: "hi-IN" });
    expect(await getSetup(e.userId)).toEqual({ language: "hi-IN", onboarded: false, name: null, languageChosen: true });
    await setSetup(e.userId, { onboarded: true });
    expect(await getSetup(e.userId)).toEqual({ language: "hi-IN", onboarded: true, name: null, languageChosen: true });
    // Saving the language later does not undo "finished".
    await setSetup(e.userId, { language: "en-IN" });
    expect(await getSetup(e.userId)).toEqual({ language: "en-IN", onboarded: true, name: null, languageChosen: true });
  });

  it("keeps each elder's setup separate", async () => {
    const a = await elder();
    const b = await elder();
    await setSetup(a.userId, { language: "hi-IN", onboarded: true });
    expect(await getSetup(b.userId)).toMatchObject({ onboarded: false });
  });
});
