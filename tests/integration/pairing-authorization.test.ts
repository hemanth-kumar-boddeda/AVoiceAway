import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { createRealHousehold } from "@/server/auth/real-household";
import { resolveSession } from "@/server/auth/sessions";
import { getCareSummary } from "@/server/care/summary";
import { setConsent } from "@/server/consent";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const ON = { REAL_HOUSEHOLDS_ENABLED: "1" };

// Review 29 Nov: in the old model a caregiver could mint an elder session and grant consent as the elder. In a real household
// that path is now closed; the synthetic sandbox keeps it so one device can run the whole demo, and is labelled as such.
describe("real household: only the elder's own phone holds authority", () => {
  it("is closed unless the operator enables it", async () => {
    await expect(createRealHousehold({ displayName: "Test Elder", deviceLabel: "p" }, {})).rejects.toMatchObject({ status: 403, code: "real_households_disabled" });
  });

  it("a caregiver cannot create an elder invite or invite other caregivers, so cannot grant consent as the elder", async () => {
    const created = await createRealHousehold({ displayName: "Test Elder", deviceLabel: "p" }, ON);
    const elder = (await resolveSession(created.token))!;
    await expect(createInvite(elder, "elder")).rejects.toMatchObject({ status: 403, code: "elder_invite_sandbox_only" });
    const { code } = await createInvite(elder, "caregiver");
    const caregiver = (await resolveSession((await redeemInvite({ code, deviceLabel: "c", displayName: "Family Member" })).token))!;
    await expect(createInvite(caregiver, "elder")).rejects.toMatchObject({ status: 403, code: "elder_invite_sandbox_only" });
    await expect(createInvite(caregiver, "caregiver")).rejects.toMatchObject({ status: 403 });
    // And a caregiver sees nothing until the elder agrees.
    await expect(getCareSummary(caregiver)).rejects.toMatchObject({ status: 403, code: "consent_required" });
    await setConsent(elder, true);
    await expect(getCareSummary(caregiver)).resolves.toMatchObject({ householdId: elder.householdId });
  });

  it("an invite code cannot be reused, and a caregiver of one real household sees only their own", async () => {
    const a = (await resolveSession((await createRealHousehold({ displayName: "Elder A", deviceLabel: "p" }, ON)).token))!;
    const b = (await resolveSession((await createRealHousehold({ displayName: "Elder B", deviceLabel: "p" }, ON)).token))!;
    const { code } = await createInvite(a, "caregiver");
    const cg = (await resolveSession((await redeemInvite({ code, deviceLabel: "c", displayName: "A's Family" })).token))!;
    await expect(redeemInvite({ code, deviceLabel: "c2", displayName: "Thief" })).rejects.toMatchObject({ status: 400 });
    await setConsent(b, true); // B consents; A's caregiver must still get nothing of B's
    await expect(getCareSummary(cg)).rejects.toMatchObject({ code: "consent_required" });
  });
});

describe("synthetic sandbox keeps the one-device demo", () => {
  it("a caregiver can still pair the elder's phone, and an elder cannot create invites", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const caregiver = (await resolveSession(demo.token))!;
    const { code } = await createInvite(caregiver, "elder");
    const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    expect(elder.role).toBe("elder");
    await expect(createInvite(elder, "caregiver")).rejects.toMatchObject({ status: 403 });
  });
});
