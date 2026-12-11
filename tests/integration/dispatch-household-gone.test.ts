import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { dispatchDue, raiseAlert } from "@/server/alerts/service";
import { createTwilio } from "@/server/alerts/telephony";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { runInBackground, settleBackground } from "@/server/background";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { markPresenterHousehold } from "@/server/presenter";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Batch B, item 6: "insert or update on table care_events violates foreign key constraint" during integration runs. Cause: the
// alert is sent in the background after a spoken emergency; when the household was deleted meanwhile (a test resetting the
// database, or an expired demo household removed in production), the notification update matched nothing but the feed entry was
// still inserted for a household that no longer existed. Twilio here is a test double; nothing reaches a phone.
const T0 = new Date("2026-12-13T05:00:00Z");
const ENV = { PRESENTER_TOKEN: "synthetic-presenter-token-for-tests-000001", TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: "+919876500001" };

async function household() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  await markPresenterHousehold(cg.householdId);
  const { code } = await createInvite(cg, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(elder, true);
  await getDb().update(schema.users).set({ phone: ENV.TELEPHONY_AUTHORIZED_NUMBERS }).where(eq(schema.users.id, cg.userId));
  await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
  return elder.householdId;
}

describe("sending an alert while its household is deleted", () => {
  it("finishes cleanly and records nothing for the deleted household", async () => {
    const householdId = await household();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const sending = new Promise<void>((r) => (entered = r));
    const telephony = createTwilio({
      accountSid: "ACtest",
      authToken: "tok",
      from: "+15005550006",
      baseUrl: "https://avoiceaway.example",
      fetch: (async () => (entered(), await gate, new Response(JSON.stringify({ sid: "SM1" }), { status: 201 }))) as unknown as typeof fetch,
    });
    const run = dispatchDue(telephony, T0, ENV);
    await sending; // the provider call is in flight
    await getDb().delete(schema.households).where(eq(schema.households.id, householdId));
    release();
    // The text was accepted by the provider: it counts as sent once, never as a provider failure to be retried (a duplicate send).
    expect(await run).toEqual({ sent: 1, failed: 0, retrying: 0 });
    expect(await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.householdId, householdId))).toEqual([]);
  });

  it("background work is tracked and can be awaited before the database is reset", async () => {
    let done = false;
    runInBackground(new Promise((r) => setTimeout(r, 50)).then(() => (done = true)));
    runInBackground(Promise.reject(new Error("logged by its own caller")));
    await settleBackground();
    expect(done).toBe(true);
  });
});
