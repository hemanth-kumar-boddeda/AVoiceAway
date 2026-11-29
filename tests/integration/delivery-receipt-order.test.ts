import { eq } from "drizzle-orm";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { applyProviderReceipt, raiseAlert } from "@/server/alerts/service";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const T0 = new Date("2026-11-28T04:00:00Z");
const waitFor = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("timed out");
};

describe("delivery receipts: an older state never overwrites a newer one", () => {
  it("'delivered' commits first while 'sent' already read the old state: the row stays 'delivered' (forced interleaving, not timing luck)", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const first = (await resolveSession(demo.token))!;
    const { code } = await createInvite(first, "elder");
    const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    await setConsent(elder, true);
    await getDb().update(schema.users).set({ phone: "+919876500001" }).where(eq(schema.users.id, first.userId));
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const [sms] = (await getDb().select().from(schema.notifications)).filter((n) => n.channel === "sms");
    await getDb().update(schema.notifications).set({ state: "pending" }).where(eq(schema.notifications.id, sms.id));

    // A second connection holds the row lock, so both receipts read "pending" and then queue their UPDATEs behind it, in a known order.
    const holder = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
    const monitor = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
    const waiting = async () => Number((await monitor`select count(*) as n from pg_stat_activity where wait_event_type = 'Lock' and query ilike '%update "notifications"%'`)[0].n);
    try {
      let release!: () => void;
      const held = holder.begin(async (tx) => {
        await tx`select 1 from notifications where id = ${sms.id} for update`;
        await new Promise<void>((r) => (release = r));
      });
      await waitFor(async () => Boolean(release));
      const delivered = applyProviderReceipt(sms.id, "delivered");
      await waitFor(async () => (await waiting()) >= 1);
      const sent = applyProviderReceipt(sms.id, "sent"); // read "pending" too; its write comes after "delivered"
      await waitFor(async () => (await waiting()) >= 2);
      release();
      await held;
      expect(await delivered).toBe(true);
      expect(await sent).toBe(false);
    } finally {
      await holder.end();
      await monitor.end();
    }
    const [row] = await getDb().select().from(schema.notifications).where(eq(schema.notifications.id, sms.id));
    expect(row.state).toBe("delivered");
  });
});
