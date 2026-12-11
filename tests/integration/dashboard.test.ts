import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { getSharing, setConsent as setConsentRaw, setSharingCategory as setSharingRaw } from "@/server/consent";
import { getDashboard, getFeedVersion, markSeen } from "@/server/care/dashboard";
import { getCareDigest } from "@/server/care/digest";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { anchorConsents, withCleanDatabase } from "./helpers";

withCleanDatabase();

const setConsent: typeof setConsentRaw = async (...a) => { await setConsentRaw(...a); await anchorConsents(MORNING); };
const setSharingCategory: typeof setSharingRaw = async (...a) => { await setSharingRaw(...a); await anchorConsents(MORNING); };

const MORNING = new Date("2026-11-28T02:45:00Z"); // 08:15 in India
const LATER = new Date("2026-11-28T03:35:00Z"); // 09:05
const NEXT_DAY = new Date("2026-11-29T02:50:00Z");

async function household() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { caregiver, elder };
}
type Elder = Awaited<ReturnType<typeof household>>["elder"];
const model = (text: string, care?: object) => JSON.stringify({ mode: "continue", emotion: "warm", text, ...(care ? { care } : {}) });
function stub(replies: (string | Error)[]) {
  let i = 0;
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async () => { const r = replies[Math.min(i++, replies.length - 1)]; if (r instanceof Error) throw r; return r; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return providers;
}
const say = (e: Elder, p: VoiceProviders, text: string, key: string, now = MORNING) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: key, now });
const bp = { action: "report_medication", medication: "BP tablet", status: "taken" };
const notes = (...n: object[]) => JSON.stringify({ notes: n });

/** The elder reports and confirms a medicine through the real turn path. */
async function reportBp(e: Elder, status: "taken" | "not_taken", key: string, now = MORNING) {
  const p = stub([model("సరే.", { ...bp, status })]);
  await say(e, p, status === "taken" ? "I took my BP tablet" : "I did not take my BP tablet", `${key}a`, now);
  await say(e, p, "yes", `${key}b`, now);
}
const bpSlot = (d: Awaited<ReturnType<typeof getDashboard>>) => d.medications!.find((m) => m.name === "BP tablet")!.slots[0];

describe("the dashboard is consent-gated and caregiver-only", () => {
  it("refuses until the elder consents, refuses elders, and refuses again after withdrawal", async () => {
    const { caregiver, elder } = await household();
    await expect(getDashboard(caregiver, {}, MORNING)).rejects.toMatchObject({ status: 403, code: "consent_required" });
    await expect(getDashboard(elder, {}, MORNING)).rejects.toMatchObject({ status: 403 });
    await setConsent(elder, true);
    expect((await getDashboard(caregiver, {}, MORNING)).elderName).toContain("Lakshmi");
    await setConsent(elder, false);
    await expect(getDashboard(caregiver, {}, MORNING)).rejects.toMatchObject({ code: "consent_required" });
  });

  it("another household sees nothing of this one, and a stranger has no access", async () => {
    const a = await household();
    const b = await household();
    await setConsent(a.elder, true);
    await setConsent(b.elder, true);
    await reportBp(a.elder, "taken", "iso");
    const mine = await getDashboard(a.caregiver, {}, MORNING);
    const theirs = await getDashboard(b.caregiver, {}, MORNING);
    expect(bpSlot(mine).state).toBe("reported_taken");
    expect(bpSlot(theirs).state).toBe("no_report");
    expect(theirs.summary.join(" ")).not.toMatch(/took it/);
  });
});

describe("what the caregiver sees follows what the elder said and confirmed", () => {
  it("nothing reported: every slot says 'no report', and it never says missed", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    const d = await getDashboard(caregiver, {}, MORNING);
    expect(d.medications!.flatMap((m) => m.slots).every((s) => s.state === "no_report")).toBe(true);
    expect(d.summary[0]).toBe("Nothing has been reported today.");
    expect(d.summary.join(" ")).not.toMatch(/missed|forgot|skipped/i); // a gap is only ever described as "no report"
    expect(d.note).toMatch(/does not mean a dose was missed/);
  });

  it("a proposal is invisible; the confirmed report appears with its time as 'reported taken'", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    const p = stub([model("సరే.", bp)]);
    await say(elder, p, "I took my BP tablet", "v1");
    expect(bpSlot(await getDashboard(caregiver, {}, MORNING)).state).toBe("no_report"); // asked, not yet confirmed
    const before = await getFeedVersion(caregiver.householdId);
    await say(elder, p, "yes", "v2");
    expect(await getFeedVersion(caregiver.householdId)).toBeGreaterThan(before);
    const d = await getDashboard(caregiver, {}, MORNING);
    expect(bpSlot(d)).toMatchObject({ state: "reported_taken", timeText: "8:15 am" });
    expect(d.summary[0]).toBe("Lakshmi said they took it in the morning (8:15 am) for the BP tablet.");
    expect(d.version).toBe(await getFeedVersion(caregiver.householdId));
  });

  it("a correction shows reported non-intake, the history, and a sentence naming both", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    await reportBp(elder, "taken", "c1");
    await reportBp(elder, "not_taken", "c2", LATER);
    const d = await getDashboard(caregiver, {}, LATER);
    const s = bpSlot(d);
    expect(s).toMatchObject({ state: "reported_not_taken", timeText: "9:05 am" });
    expect(s.history).toEqual([expect.objectContaining({ status: "taken", timeText: "8:15 am", replacedTimeText: "9:05 am" })]);
    expect(d.summary.join(" ")).toContain("was corrected: first taken (8:15 am), then not taken (9:05 am).");
  });

  it("wellness notes appear as short labels with times, never the elder's sentence", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    const p = stub([model("అయ్యో."), notes({ kind: "symptom", label: "headache" }, { kind: "meal", label: "two idlis" })]);
    await say(elder, p, "I have a headache and I had two idlis and this is my private story", "w1");
    const d = await getDashboard(caregiver, {}, MORNING);
    expect(d.wellness!.map((w) => `${w.kind}:${w.label}`)).toEqual(["symptom:headache", "meal:two idlis"]);
    expect(JSON.stringify(d)).not.toMatch(/private story/);
    expect(d.summary.join(" ")).toContain("Symptoms mentioned: headache.");
  });

  it("days: yesterday shows yesterday's report, future and old dates are refused", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    await reportBp(elder, "taken", "d1");
    expect(bpSlot(await getDashboard(caregiver, { date: "2026-11-28" }, NEXT_DAY)).state).toBe("reported_taken");
    expect(bpSlot(await getDashboard(caregiver, {}, NEXT_DAY)).state).toBe("no_report");
    await expect(getDashboard(caregiver, { date: "2026-11-30" }, NEXT_DAY)).rejects.toMatchObject({ status: 400 });
    await expect(getDashboard(caregiver, { date: "2026-11-01" }, NEXT_DAY)).rejects.toMatchObject({ status: 400 });
    await expect(getDashboard(caregiver, { date: "not-a-date" }, NEXT_DAY)).rejects.toMatchObject({ status: 400 });
  });
});

describe("the elder controls what family sees", () => {
  it("hiding a kind removes it from the dashboard and the digest, says so, and sharing again restores it; each change is in the feed", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    await reportBp(elder, "taken", "s1");
    await say(elder, stub([model("అయ్యో."), notes({ kind: "symptom", label: "headache" })]), "I have a headache", "s2");
    const v0 = await getFeedVersion(caregiver.householdId);

    await setSharingCategory(elder, "wellness", false);
    expect(await getFeedVersion(caregiver.householdId)).toBeGreaterThan(v0);
    let d = await getDashboard(caregiver, {}, MORNING);
    expect(d.wellness).toBeNull();
    expect(bpSlot(d).state).toBe("reported_taken");
    expect(d.summary.join(" ")).toContain("Wellness notes are not being shared with family.");
    expect(d.summary.join(" ")).not.toMatch(/headache/);
    expect((await getCareDigest(caregiver, 1, MORNING)).days[0].wellness).toEqual([]);
    expect((await getCareDigest(elder, 1, MORNING)).days[0].wellness).toHaveLength(1); // the elder still sees their own

    await setSharingCategory(elder, "medication", false);
    d = await getDashboard(caregiver, {}, MORNING);
    expect(d.medications).toBeNull();
    expect(JSON.stringify(d)).not.toMatch(/BP tablet/);
    expect(await getSharing(caregiver.householdId)).toEqual({ active: true, medication: false, wellness: false });

    await setSharingCategory(elder, "medication", true);
    await setSharingCategory(elder, "wellness", true);
    d = await getDashboard(caregiver, {}, MORNING);
    expect(bpSlot(d).state).toBe("reported_taken");
    expect(d.wellness).toHaveLength(1);
    const events = await getDb().select().from(schema.careEvents);
    expect(events.filter((e) => e.type === "consent.sharing_changed")).toHaveLength(4);
  });

  it("choosing the same setting twice changes nothing; only the elder can choose", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    await setSharingCategory(elder, "wellness", false);
    const v = await getFeedVersion(caregiver.householdId);
    await setSharingCategory(elder, "wellness", false);
    expect(await getFeedVersion(caregiver.householdId)).toBe(v);
    await expect(setSharingCategory(caregiver, "wellness", true)).rejects.toMatchObject({ status: 403 });
  });

  it("withdrawing consent makes everything vanish for the caregiver, and sharing again brings it back", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    await reportBp(elder, "taken", "w1");
    await setConsent(elder, false);
    await expect(getDashboard(caregiver, {}, MORNING)).rejects.toMatchObject({ code: "consent_required" });
    await expect(getCareDigest(caregiver, 1, MORNING)).rejects.toMatchObject({ code: "consent_required" });
    await setConsent(elder, true);
    expect(bpSlot(await getDashboard(caregiver, {}, MORNING)).state).toBe("reported_taken");
  });
});

describe("new updates and the seen marker (the base for Phase 5 acknowledgements)", () => {
  it("counts visible updates since the caregiver last looked, per caregiver, and respects hidden kinds", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    expect((await getDashboard(caregiver, {}, MORNING)).newSince).toBe(0);
    await reportBp(elder, "taken", "n1");
    await say(elder, stub([model("అయ్యో."), notes({ kind: "symptom", label: "headache" })]), "I have a headache", "n3");
    expect((await getDashboard(caregiver, {}, MORNING)).newSince).toBe(2);
    await setSharingCategory(elder, "wellness", false);
    expect((await getDashboard(caregiver, {}, MORNING)).newSince).toBe(1); // a hidden kind is not counted
    await setSharingCategory(elder, "wellness", true);
    await markSeen(caregiver);
    expect((await getDashboard(caregiver, {}, MORNING)).newSince).toBe(0);
    await say(elder, stub([model("అయ్యో."), notes({ kind: "meal", label: "dosa" })]), "I had dosa for breakfast", "n4");
    expect((await getDashboard(caregiver, {}, MORNING)).newSince).toBe(1);
  });
  it("only a caregiver can mark seen, and only with consent", async () => {
    const { caregiver, elder } = await household();
    await expect(markSeen(caregiver)).rejects.toMatchObject({ code: "consent_required" });
    await setConsent(elder, true);
    await expect(markSeen(elder)).rejects.toMatchObject({ status: 403 });
    expect((await markSeen(caregiver)).lastSeenEventId).toBeGreaterThan(0);
  });
});

describe("honesty when saving fails", () => {
  it("if the wellness check cannot run, the elder is told nothing was noted, and nothing appears for family", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    const down = stub([model("అయ్యో, అలాగా."), new ProviderError("gemini", "unavailable", "busy")]);
    const out = await say(elder, down, "I slept badly last night", "f1");
    expect(out).toMatchObject({ status: "ok", care: null });
    expect(out.status === "ok" && out.reply).toBe("అయ్యో, అలాగా. I couldn't note that down just now. Please tell me again in a little while.");
    expect((await getDashboard(caregiver, {}, MORNING)).wellness).toEqual([]);
    // Telling it again once the service is back saves it, once.
    const up = stub([model("అయ్యో."), notes({ kind: "sleep", label: "slept badly" })]);
    await say(elder, up, "I slept badly last night", "f2");
    expect((await getDashboard(caregiver, {}, MORNING)).wellness!.map((w) => w.label)).toEqual(["slept badly"]);
  });

  it("a success never carries the failure line, and a failed turn writes nothing at all", async () => {
    const { elder } = await household();
    const ok = await say(elder, stub([model("అయ్యో."), notes({ kind: "sleep", label: "slept badly" })]), "I slept badly last night", "g1");
    expect(ok.status === "ok" && ok.reply).not.toMatch(/couldn't note/);
    const broken = stub([new ProviderError("gemini", "unavailable", "down")]);
    await expect(say(elder, broken, "I have a headache", "g2")).rejects.toMatchObject({ kind: "unavailable" });
    expect((await getDb().select().from(schema.wellnessEvents)).map((r) => r.label)).toEqual(["slept badly"]);
  });
});
