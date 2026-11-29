import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Review 29 Nov: invite pairing has no identity check, so a caregiver can mint an elder session and grant consent as the elder.
// That cannot be blocked without identity verification (production work); until then it must at least be traceable.
describe("elder pairing and consent are traceable to who invited and which device acted", () => {
  it("records the inviting caregiver on device.paired and the acting session on consent.granted", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const caregiver = (await resolveSession(demo.token))!;
    const { code } = await createInvite(caregiver, "elder");
    const paired = await redeemInvite({ code, deviceLabel: "phone" });
    const elder = (await resolveSession(paired.token))!;
    await setConsent(elder, true);
    const events = await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.householdId, caregiver.householdId));
    const pairedEvent = events.find((e) => e.type === "device.paired" && (e.payload as { role?: string }).role === "elder")!;
    expect((pairedEvent.payload as { invitedBy?: string }).invitedBy).toBe(caregiver.userId);
    const consent = events.find((e) => e.type === "consent.granted")!;
    expect((consent.payload as { sessionId?: string }).sessionId).toBe(elder.sessionId);
  });
});
