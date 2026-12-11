import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createTwilio } from "@/server/alerts/telephony";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent, setSharingCategory } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { duePrompts, markPromptShown, materializePrompts, PROACTIVE, setProactiveEnabled, settlePrompts, zonedInstant } from "@/server/proactive/scheduler";
import { runTick } from "@/server/proactive/tick";
import { setPersona } from "@/server/voice/persona";
import { synthesizeTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// 28 Nov 2026 in India (UTC+5:30). The demo medicines: BP tablet 08:00; sugar tablet 08:30 and 20:30.
const ist = (hhmm: string, day = "2026-11-28") => zonedInstant(day, hhmm, "Asia/Kolkata");

async function household(opts: { consent?: boolean } = {}) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (opts.consent !== false) await setConsent(elder, true);
  return { elder, caregiver };
}
const prompts = () => getDb().select().from(schema.proactivePrompts);
const notes = () => getDb().select().from(schema.notifications);
const elderSays = (elder: { householdId: string; userId: string }, at: Date) =>
  getDb().insert(schema.conversationTurns).values({ householdId: elder.householdId, elderId: elder.userId, role: "elder", text: "ok", createdAt: at });

describe("zonedInstant", () => {
  it("is the UTC moment at which the local clock reads that time", () => {
    expect(zonedInstant("2026-11-28", "08:00", "Asia/Kolkata").toISOString()).toBe("2026-11-28T02:30:00.000Z");
    expect(zonedInstant("2026-11-28", "20:30", "Asia/Kolkata").toISOString()).toBe("2026-11-28T15:00:00.000Z");
    expect(zonedInstant("2026-07-01", "09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z"); // daylight saving
  });
});

describe("reminders are created by the scheduler, with every browser closed", () => {
  it("nothing before the time; one reminder after, naming what the family scheduled, stored as something AVoiceAway said", async () => {
    const { elder } = await household();
    expect((await materializePrompts(ist("07:59"))).created).toBe(0);
    expect((await materializePrompts(ist("08:05"))).created).toBe(1);
    const [p] = await prompts();
    expect(p).toMatchObject({ kind: "medicine_reminder", slot: "morning", state: "scheduled", localDate: "2026-11-28" });
    const [turn] = await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.id, p.turnId!));
    expect(turn).toMatchObject({ role: "assistant", language: "te-IN" });
    expect(turn.text).toContain("BP tablet");
    expect(turn.text).toContain("sugar tablet");
    expect(turn.text).not.toMatch(/take two|double|extra dose|మళ్ళీ/i); // a reminder names the medicines; it never gives a dose
    // The same moment again, or a second scheduler, creates nothing more.
    expect((await materializePrompts(ist("08:05"))).created).toBe(0);
    expect((await materializePrompts(ist("08:20"))).created).toBe(0);
    expect(await prompts()).toHaveLength(1);
    void elder;
  });

  it("the reminder can be spoken like any reply, and is in the conversation the next turn continues from", async () => {
    const { elder } = await household();
    await materializePrompts(ist("08:05"));
    const [due] = await duePrompts(elder, ist("08:06"));
    const spoken = await synthesizeTurn({ actor: elder, tts: { speak: async (t) => ({ audio: new TextEncoder().encode(t), contentType: "audio/mpeg" }) }, turnId: due.turnId });
    expect(new TextDecoder().decode(spoken.audio)).toBe(due.text);
  });

  it("does not remind for medicines the elder has already reported today", async () => {
    const { elder } = await household();
    const meds = await getDb().select().from(schema.medications);
    for (const m of meds.filter((x) => x.name.includes("Amlodipine") || x.aliases.includes("sugar tablet")))
      await getDb().insert(schema.medicationReports).values({ householdId: elder.householdId, elderId: elder.userId, medicationId: m.id, slot: "morning", localDate: "2026-11-28", status: "taken", source: "elder_voice", reportedAt: ist("07:50") });
    expect((await materializePrompts(ist("08:05"))).created).toBe(0);
  });

  it("after downtime it does not backfill an old time of day, but the daily check-in is still made", async () => {
    await household();
    const late = new Date(ist("08:00").getTime() + PROACTIVE.medicineWindowMs + 60_000);
    expect((await materializePrompts(late)).created).toBe(1); // 10:01: only the 10:00 check-in
    expect((await prompts())[0].kind).toBe("wellness_checkin");
  });

  it("the daily check-in greets in the elder's language and form of address", async () => {
    const { elder } = await household();
    await setPersona(elder.userId, { address: "amma" });
    await materializePrompts(ist("10:05"));
    const [p] = (await prompts()).filter((x) => x.kind === "wellness_checkin");
    const [turn] = await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.id, p.turnId!));
    expect(turn.text).toMatch(/శుభోదయం అమ్మా! ఎలా ఉన్నారు అండి/);
  });

  it("the elder can switch AVoiceAway's own initiative off, and on again", async () => {
    const { elder } = await household();
    await setProactiveEnabled(elder, false);
    expect((await materializePrompts(ist("08:05"))).created).toBe(0);
    await setProactiveEnabled(elder, true);
    expect((await materializePrompts(ist("08:05"))).created).toBe(1);
  });

  it("only the elder's own device can mark a prompt shown, and shown is recorded only then", async () => {
    const { elder } = await household();
    await materializePrompts(ist("08:05"));
    const [p] = await prompts();
    expect(p.shownAt).toBeNull();
    const other = await household();
    await expect(markPromptShown(other.elder, p.id)).rejects.toMatchObject({ status: 404 });
    expect((await duePrompts(other.elder, ist("08:06")))).toEqual([]);
    await markPromptShown(elder, p.id, ist("08:07"));
    expect((await prompts())[0]).toMatchObject({ state: "shown", shownAt: ist("08:07") });
  });
});

describe("when nobody answers, the family is told honestly", () => {
  const SILENT = ist("08:05");
  const LATER = new Date(ist("08:00").getTime() + PROACTIVE.medicineGraceMs + 60_000);

  it("a reply from the elder settles the reminder: no notice is sent", async () => {
    const { elder } = await household();
    await materializePrompts(SILENT);
    await elderSays(elder, ist("08:20"));
    expect(await settlePrompts(LATER)).toMatchObject({ answered: 1, unanswered: 0 });
    expect(await notes()).toHaveLength(0);
  });

  it("no reply in time: the caregiver gets an in-app notice and, with a number, a text that says it is not a missed dose", async () => {
    const { elder, caregiver } = await household();
    await getDb().update(schema.users).set({ phone: "+919876500001" }).where(eq(schema.users.id, caregiver.userId));
    await materializePrompts(SILENT);
    expect(await settlePrompts(ist("08:30"))).toMatchObject({ unanswered: 0 }); // still within the grace period
    expect(await settlePrompts(LATER)).toMatchObject({ unanswered: 1 });
    expect(await settlePrompts(LATER)).toMatchObject({ unanswered: 0 }); // once
    const n = await notes();
    expect(n.map((x) => x.channel).sort()).toEqual(["in_app", "sms"]);
    expect(n.every((x) => x.kind === "no_response" && x.state === "pending")).toBe(true);

    const bodies: string[] = [];
    const t = createTwilio({ accountSid: "AC", authToken: "t", from: "+15005550006", baseUrl: "https://avoiceaway.example", fetch: (async (_u: unknown, init?: RequestInit) => (bodies.push(String(new URLSearchParams(String(init?.body)).get("Body"))), new Response(JSON.stringify({ sid: "SM1" }), { status: 201 }))) as typeof fetch });
    await runTick({ telephony: t, now: LATER });
    expect(n.length).toBe(2);
    // The household is a public demo (not started by the presenter), so nothing leaves the building: the text is recorded as blocked, not sent.
    expect((await notes()).find((x) => x.channel === "sms")).toMatchObject({ state: "failed", lastError: "blocked_not_presenter_household" });
    expect(bodies).toEqual([]);
    void elder;
  });

  it("the text itself never says a dose was missed", async () => {
    const { family } = await import("@/server/alerts/messages");
    expect(family.noResponse("en-IN", "Lakshmi", "medicine", "morning")).toMatch(/does not mean a dose was missed/);
    expect(family.noResponse("hi-IN", "Lakshmi", "medicine", "morning")).toMatch(/यह नहीं कि दवा छूटी/);
  });

  it("nothing is sent about medicine if the elder hides medicine from family, or has not agreed to share at all", async () => {
    const hidden = await household();
    await setSharingCategory(hidden.elder, "medication", false);
    await materializePrompts(SILENT);
    await settlePrompts(LATER);
    expect(await notes()).toHaveLength(0);
    expect((await prompts())[0].state).toBe("unanswered"); // still recorded for the elder's side, but nobody is told

    const noConsent = await household({ consent: false });
    void noConsent;
    await materializePrompts(SILENT);
    await settlePrompts(LATER);
    expect(await notes()).toHaveLength(0);
  });

  it("the whole tick is safe to repeat and sends nothing twice", async () => {
    await household();
    const r1 = await runTick({ now: SILENT });
    const r2 = await runTick({ now: SILENT });
    expect(r1.prompts.created).toBe(1);
    expect(r2.prompts.created).toBe(0);
  });
});
