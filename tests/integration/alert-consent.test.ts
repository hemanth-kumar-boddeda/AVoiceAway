import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { acknowledgeAlert, caregiverAlerts, raiseAlert, recordReceipt } from "@/server/alerts/service";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

// v6: what a caregiver may learn about an emergency. A SPOKEN emergency is only passed to family under routine sharing consent; the SOS BUTTON
// carries its own one-time authorisation (see sos-emergency-consent.test.ts). The alert LIST follows what was really queued: no notification
// was authorised, so the family screen shows nothing, and an alert that WAS sent stays visible after sharing is withdrawn.
withCleanDatabase();

async function household(consent: boolean) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (consent) await setConsent(elder, true);
  return { caregiver, elder };
}
const sos = (elder: { householdId: string; userId: string }, urgentKind: string | null = "chest") => raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind });

describe("spoken alerts raised without sharing consent are not visible to family", () => {
  it("the alert list is empty, the kind of emergency is not leaked, and the caregiver cannot acknowledge it", async () => {
    const { caregiver, elder } = await household(false);
    const raised = await sos(elder, "chest");
    expect(raised.familyAlerted).toBe(false);
    expect(await caregiverAlerts(caregiver)).toEqual([]);
    await expect(acknowledgeAlert(caregiver, raised.alertId)).rejects.toMatchObject({ status: 404 });
    expect((await getDb().select().from(schema.alerts).where(eq(schema.alerts.id, raised.alertId)))[0].state).toBe("open");
    await expect(recordReceipt(caregiver, raised.alertId)).resolves.toBeUndefined();
  });

  it("an alert sent while sharing was on stays visible after sharing is withdrawn (emergency in progress)", async () => {
    const { caregiver, elder } = await household(true);
    const raised = await sos(elder);
    expect(raised.familyAlerted).toBe(true);
    await setConsent(elder, false);
    const seen = await caregiverAlerts(caregiver);
    expect(seen).toHaveLength(1);
    expect(seen[0].id).toBe(raised.alertId);
  });

  it("an alert raised AFTER withdrawal is not visible, even though an earlier one was", async () => {
    const { caregiver, elder } = await household(true);
    const first = await sos(elder);
    await getDb().update(schema.alerts).set({ state: "closed" }).where(eq(schema.alerts.id, first.alertId));
    await setConsent(elder, false);
    const second = await sos(elder, "breathing");
    expect(second.familyAlerted).toBe(false);
    expect((await caregiverAlerts(caregiver)).map((a) => a.id)).toEqual([first.alertId]);
  });
});
