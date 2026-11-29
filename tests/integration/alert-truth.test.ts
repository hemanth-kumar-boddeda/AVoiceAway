import { eq, ne } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { elderAlertStatus, escalateDue, POLICY, raiseAlert } from "@/server/alerts/service";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const T0 = new Date("2026-11-28T04:00:00Z");
const after = (ms: number) => new Date(T0.getTime() + ms);

async function setup() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const first = (await resolveSession(demo.token))!;
  const { code } = await createInvite(first, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(elder, true);
  await getDb().update(schema.users).set({ phone: "+919876500001" }).where(eq(schema.users.id, first.userId));
  return elder;
}

describe("Phase 8 review: what the elder is told matches what is really happening", () => {
  it("escalated alert whose phone texts and calls all failed (only the in-app notice is live) does not say 'I'm trying more people'", async () => {
    const elder = await setup();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", now: T0 });
    await escalateDue(after(POLICY.callAfterMs));
    await getDb().update(schema.notifications).set({ state: "failed", lastError: "test" }).where(ne(schema.notifications.channel, "in_app"));
    const text = (await elderAlertStatus(elder, "en-IN", after(POLICY.callAfterMs + 1000)))!.text;
    expect(text).not.toMatch(/trying more people/i);
    expect(text).toMatch(/112/);
  });
});
