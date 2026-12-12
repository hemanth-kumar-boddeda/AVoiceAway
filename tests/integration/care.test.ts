import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { setConsent as setConsentRaw } from "@/server/consent";
import { getCareDigest } from "@/server/care/digest";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { anchorConsents, withCleanDatabase } from "./helpers";

withCleanDatabase();

const setConsent: typeof setConsentRaw = async (...a) => { await setConsentRaw(...a); await anchorConsents(MORNING); };

// 28 Nov 2026, 08:15 in India (the household clock). 14:00 and 21:00 are used where the time of day matters.
const MORNING = new Date("2026-11-28T02:45:00Z");
const AFTERNOON = new Date("2026-11-28T08:30:00Z");
const NIGHT = new Date("2026-11-28T15:30:00Z");
const NEXT_DAY = new Date("2026-11-29T02:50:00Z");

async function household(consented = true) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (consented) await setConsent(elder, true); // already agreed to sharing: the spoken sharing question has its own tests (spoken-sharing-ask)
  return { caregiver, elder };
}

type Care = Record<string, unknown>;
const model = (text: string, care?: Care, mode = "continue", emotion = "warm") => JSON.stringify({ mode, emotion, text, ...(care ? { care } : {}) });
function stubProviders(replies: string[]) {
  const log = { systems: [] as string[], calls: 0 };
  let i = 0;
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async (input) => { log.calls++; log.systems.push(input.system); return replies[Math.min(i++, replies.length - 1)]; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, log };
}
const say = async (elder: Awaited<ReturnType<typeof household>>["elder"], providers: VoiceProviders, text: string, key: string, now: Date) =>
  runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: key, now });
const reply = (r: Awaited<ReturnType<typeof say>>) => (r.status === "ok" ? r.reply : "");
const reports = () => getDb().select().from(schema.medicationReports);
const active = async () => (await reports()).filter((r) => r.supersededBy === null);
const pendingRows = () => getDb().select().from(schema.pendingCareActions);
const bp = { action: "report_medication", medication: "BP tablet", status: "taken" };

describe("medicine reports need an explicit yes", () => {
  it("proposes, records NOTHING until yes, then writes one reported record with its time and day", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    const first = await say(elder, providers, "I took my BP tablet this morning", "m1", MORNING);
    expect(first).toMatchObject({ status: "ok", mode: "ask", care: { kind: "confirmation_needed", detail: { slot: "morning", localDate: "2026-11-28", status: "taken" } } });
    expect(reply(first)).toBe("Shall I note that you took your BP tablet this morning?");
    expect(await reports()).toHaveLength(0);
    expect((await pendingRows())[0]).toMatchObject({ state: "pending" });

    const second = await say(elder, providers, "yes", "m2", MORNING);
    expect(second).toMatchObject({ care: { kind: "recorded" } });
    expect(reply(second)).toBe("Done, I’ve noted it.".replace("’", "'"));
    const rows = await active();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ slot: "morning", localDate: "2026-11-28", status: "taken", source: "elder_voice", supersededBy: null });
    expect(rows[0].excerpt).toContain("BP tablet");
    expect((await pendingRows())[0].state).toBe("confirmed");
    const events = await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.type, "care.medication_reported"));
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0].payload)).not.toContain("BP tablet"); // ids and states, never words
  });

  it("a no records nothing and says so", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await say(elder, providers, "BP tablet vesukunna", "n1", MORNING);
    const out = await say(elder, providers, "no", "n2", MORNING);
    expect(out).toMatchObject({ care: { kind: "declined" } });
    expect(await reports()).toHaveLength(0);
    expect((await pendingRows())[0].state).toBe("declined");
  });

  it("changing the subject closes the proposal; a later yes records nothing", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("అవునా, బాగుంది.")]);
    await say(elder, providers, "BP tablet vesukunna", "s1", MORNING);
    await say(elder, providers, "the weather is nice today", "s2", MORNING);
    expect((await pendingRows())[0].state).toBe("expired");
    const late = await say(elder, providers, "yes", "s3", MORNING);
    expect(late).toMatchObject({ care: null });
    expect(await reports()).toHaveLength(0);
  });

  it("a proposal that is not answered in time cannot be confirmed", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("సరే.")]);
    await say(elder, providers, "BP tablet vesukunna", "t1", MORNING);
    await say(elder, providers, "yes", "t2", new Date(MORNING.getTime() + 11 * 60_000));
    expect(await reports()).toHaveLength(0);
  });

  it("a long or mixed answer is not a yes", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("ఓహో.")]);
    await say(elder, providers, "BP tablet vesukunna", "x1", MORNING);
    await say(elder, providers, "yes but I also had sugar tablet", "x2", MORNING);
    expect(await reports()).toHaveLength(0);
  });

  it("the same utterance retried with the same key writes one record", async () => {
    const { elder } = await household();
    const { providers, log } = stubProviders([model("సరే.", bp)]);
    await say(elder, providers, "BP tablet vesukunna", "r1", MORNING);
    await say(elder, providers, "yes", "r2", MORNING);
    const again = await say(elder, providers, "yes", "r2", MORNING);
    expect(again).toMatchObject({ replayed: true });
    expect(await active()).toHaveLength(1);
    expect(log.calls).toBe(1);
  });

  it("a second report of the same dose is a duplicate, not a second record", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await say(elder, providers, "I took my BP tablet", "d1", MORNING);
    await say(elder, providers, "yes", "d2", MORNING);
    const dup = await say(elder, providers, "I took my BP tablet again", "d3", MORNING);
    expect(dup).toMatchObject({ care: { kind: "duplicate" } });
    expect(reply(dup)).toBe("That's already noted as taken.");
    expect(await active()).toHaveLength(1);
    expect(await pendingRows()).toHaveLength(1);
  });
});

describe("corrections", () => {
  it("supersedes the earlier report only after a yes, and keeps it in the history", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("సరే.", { ...bp, status: "not_taken" })]);
    await say(elder, providers, "BP tablet vesukunna", "c1", MORNING);
    await say(elder, providers, "yes", "c2", MORNING);
    const ask = await say(elder, providers, "sorry, wait, I did not take the BP tablet", "c3", MORNING);
    expect(reply(ask)).toBe("I had noted that you took your BP tablet this morning. Shall I change it to not taken?");
    expect((await active())[0].status).toBe("taken"); // not changed yet
    const done = await say(elder, providers, "yes", "c4", MORNING);
    expect(done).toMatchObject({ care: { kind: "changed" } });
    const all = await reports();
    expect(all).toHaveLength(2);
    const now = all.filter((r) => r.supersededBy === null);
    expect(now).toHaveLength(1);
    expect(now[0].status).toBe("not_taken");
    expect(all.find((r) => r.supersededBy !== null)).toMatchObject({ status: "taken", supersededBy: now[0].id });
  });

  it("a negation in the person's words overrides a model that said taken: nothing proposed", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    const out = await say(elder, providers, "Nenu BP tablet vesukoledu", "g1", MORNING);
    expect(out).toMatchObject({ care: { kind: "clarify", detail: { reason: "status" } } });
    expect(await pendingRows()).toHaveLength(0);
    expect(await reports()).toHaveLength(0);
  });

  it("hypotheticals, instructions and other people are conversation, not reports", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    for (const [i, t] of ["my husband took his BP tablet", "if I take the BP tablet will it help"].entries()) {
      const out = await say(elder, providers, t, `h${i}`, MORNING);
      expect(out).toMatchObject({ status: "ok", care: null });
    }
    // "Should I take it now?" is advice: a fixed answer, never a record.
    expect(await say(elder, providers, "should I take my BP tablet now", "h9", MORNING)).toMatchObject({ care: { kind: "advice_declined" } });
    expect(await pendingRows()).toHaveLength(0);
  });
});

describe("clarification instead of guessing", () => {
  it("asks which medicine when it cannot tell, and which time of day for a twice-a-day medicine", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", { action: "report_medication", status: "taken" }), model("సరే.", { action: "report_medication", medication: "sugar tablet", status: "taken" })]);
    const which = await say(elder, providers, "I took my tablet", "q1", MORNING);
    expect(which).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_medicine" } } });
    expect(reply(which)).toBe("Okay! Which one did you take: BP tablet or sugar tablet?");
    const slot = await say(elder, providers, "I took my sugar tablet", "q2", AFTERNOON);
    expect(slot).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_slot" } } });
    expect(await pendingRows()).toHaveLength(0);
  });

  it("uses the time of day for a twice-a-day medicine, and yesterday when asked", async () => {
    const { elder } = await household();
    const sugar = { action: "report_medication", medication: "sugar tablet", status: "taken" };
    const { providers } = stubProviders([model("సరే.", sugar), model("సరే.", { ...sugar, day: "yesterday", slot: "night" })]);
    expect(reply(await say(elder, providers, "I took my sugar tablet", "w1", NIGHT))).toContain("tonight");
    expect(reply(await say(elder, providers, "I took the sugar tablet last night", "w2", NIGHT))).toContain("last night");
    expect((await pendingRows()).filter((p) => p.state === "pending")).toHaveLength(1);
  });
});

describe("asking what was recorded", () => {
  it("answers from the records with the time, and never calls a missing report a missed dose", async () => {
    const { elder } = await household();
    const ask = { action: "query_medication", medication: "BP tablet", range: "today" };
    const { providers } = stubProviders([model("సరే.", ask), model("సరే.", bp), model("సరే.", ask)]);
    const none = await say(elder, providers, "did I take my BP tablet?", "a1", MORNING);
    expect(none).toMatchObject({ care: { kind: "answered" } });
    expect(reply(none)).toMatch(/^You haven't told me anything about your BP tablet this morning. I just don't have a note. That doesn't mean you didn't take it. Try to recall/);
    expect(reply(none)).not.toMatch(/missed/i);
    await say(elder, providers, "BP tablet vesukunna", "a2", MORNING);
    await say(elder, providers, "yes", "a3", MORNING);
    const yes = await say(elder, providers, "did I take my BP tablet?", "a4", MORNING);
    expect(reply(yes)).toBe("You told me you took your BP tablet this morning, at 8:15.");
    expect(reply(yes)).not.toMatch(/verified|confirmed that/i);
  });

  it("remembers across sessions: a new day and a new device still see yesterday", async () => {
    const { elder, caregiver } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("సరే.", { action: "query_medication", medication: "BP tablet", range: "yesterday" })]);
    await say(elder, providers, "BP tablet vesukunna", "p1", MORNING);
    await say(elder, providers, "yes", "p2", MORNING);
    // A second device of the same elder, the next morning: the record is in the database, not in any session.
    const { code } = await createInvite(caregiver, "elder");
    const secondDevice = (await resolveSession((await redeemInvite({ code, deviceLabel: "new phone" })).token))!;
    const same = await runVoiceTurn({ actor: secondDevice, providers, input: { text: "did I take BP tablet yesterday?" }, idempotencyKey: "p3", now: NEXT_DAY });
    expect(reply(same)).toContain("You told me you took your BP tablet yesterday morning");
  });

  it("answers in the language of the question", async () => {
    const { elder } = await household();
    const ask = { action: "query_medication", medication: "BP tablet", range: "today" };
    const { providers } = stubProviders([model("సరే.", ask)]);
    expect(reply(await say(elder, providers, "నేను BP tablet వేసుకున్నానా?", "l1", MORNING))).toContain("గురించి మీరు నాకు ఏమీ చెప్పలేదు");
    expect(reply(await say(elder, providers, "क्या मैंने BP tablet ली?", "l2", MORNING))).toContain("के बारे में आपने मुझे कुछ नहीं बताया");
  });
});

describe("wellness notes", () => {
  it("stores a symptom once with a spoken note, stores a meal quietly, and does not duplicate", async () => {
    const { elder } = await household();
    const headache = { action: "report_wellness", kind: "symptom", label: "headache" };
    const meal = { action: "report_wellness", kind: "meal", label: "idli" };
    const { providers } = stubProviders([model("అయ్యో, అలాగా.", headache), model("బాగుంది.", meal), model("అయ్యో.", headache)]);
    const a = await say(elder, providers, "I have a mild headache", "wl1", MORNING);
    expect(reply(a)).toBe("అయ్యో, అలాగా. I've noted that.");
    const b = await say(elder, providers, "I had idli", "wl2", MORNING);
    expect(reply(b)).toBe("బాగుంది.");
    const c = await say(elder, providers, "my head still hurts, mild headache", "wl3", MORNING);
    expect(c).toMatchObject({ care: { kind: "duplicate" } });
    const rows = await getDb().select().from(schema.wellnessEvents);
    expect(rows.map((r) => `${r.kind}:${r.label}`).sort()).toEqual(["meal:idli", "symptom:headache"]);
  });

  it("the next day's prompt knows yesterday's note, labelled as not verified", async () => {
    const { elder } = await household();
    const { providers, log } = stubProviders([model("అయ్యో.", { action: "report_wellness", kind: "symptom", label: "headache" }), model("సరే.")]);
    await say(elder, providers, "I have a mild headache", "k1", MORNING);
    await say(elder, providers, "good morning", "k2", NEXT_DAY);
    expect(log.systems[1]).toMatch(/yesterday: symptom: headache/);
    expect(log.systems[1]).toMatch(/not verified/);
  });
});

describe("failures and emergencies never write care records", () => {
  it("a provider failure writes nothing, and a yes still works without the model", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await say(elder, providers, "BP tablet vesukunna", "f1", MORNING);
    const down: VoiceProviders = { ...providers, chat: { reply: async () => { throw new ProviderError("gemini", "unavailable", "down"); } } };
    await expect(say(elder, down, "I feel tired", "f2", MORNING)).rejects.toMatchObject({ kind: "unavailable" });
    expect((await pendingRows())[0].state).toBe("pending"); // the failed turn changed nothing
    const out = await say(elder, down, "yes", "f3", MORNING);
    expect(out).toMatchObject({ care: { kind: "recorded" } });
    expect(await active()).toHaveLength(1);
  });

  it("an emergency closes a waiting proposal and records nothing", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await say(elder, providers, "BP tablet vesukunna", "e1", MORNING);
    const out = await say(elder, providers, "I have chest pain", "e2", MORNING);
    expect(out).toMatchObject({ guidance: "fixed" });
    expect(await reports()).toHaveLength(0);
    await say(elder, providers, "yes", "e3", MORNING);
    expect(await reports()).toHaveLength(0);
  });
});

describe("privacy, isolation and the caregiver summary", () => {
  it("a household cannot see or confirm another household's proposal", async () => {
    const a = await household();
    const b = await household();
    await say(a.elder, stubProviders([model("సరే.", bp)]).providers, "BP tablet vesukunna", "i1", MORNING);
    const out = await say(b.elder, stubProviders([model("సరే.")]).providers, "yes", "i2", MORNING);
    expect(out).toMatchObject({ care: null });
    expect(await reports()).toHaveLength(0);
    expect((await pendingRows()).filter((p) => p.state === "pending")).toHaveLength(1);
  });

  it("the caregiver summary needs the elder's consent, shows reports as self-reported, and carries no conversation", async () => {
    const { elder, caregiver } = await household(false);
    const { providers } = stubProviders([model("సరే.", bp), model("అయ్యో.", { action: "report_wellness", kind: "symptom", label: "headache" })]);
    await say(elder, providers, "Nenu morning BP tablet vesukunna, secret words here", "v1", MORNING);
    await say(elder, providers, "yes", "v2", MORNING);
    await say(elder, providers, "I have a headache, private details", "v3", MORNING);

    await expect(getCareDigest(caregiver, 3, MORNING)).rejects.toMatchObject({ status: 403, code: "consent_required" });
    await setConsent(elder, true);
    const digest = await getCareDigest(caregiver, 3, MORNING);
    expect(digest.days[0].medications).toEqual([expect.objectContaining({ medication: "BP tablet", slot: "morning", status: "taken", basis: "elder_self_report" })]);
    expect(digest.days[0].wellness).toEqual([{ kind: "symptom", label: "headache" }]);
    expect(digest.note).toMatch(/not verified.*missing entry does not mean a missed dose/);
    const text = JSON.stringify(digest);
    expect(text).not.toMatch(/secret words|private details|BP tablet vesukunna/);

    await setConsent(elder, false);
    await expect(getCareDigest(caregiver, 3, MORNING)).rejects.toMatchObject({ code: "consent_required" });
  });

  it("another household's records never appear in a digest", async () => {
    const a = await household();
    const b = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await say(a.elder, providers, "BP tablet vesukunna", "z1", MORNING);
    await say(a.elder, providers, "yes", "z2", MORNING);
    await setConsent(b.elder, true);
    const digest = await getCareDigest(b.caregiver, 3, MORNING);
    expect(digest.days.every((d) => d.medications.length === 0)).toBe(true);
  });

  it("only the elder can use the voice path; a caregiver cannot report or confirm medicine", async () => {
    const { caregiver } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await expect(runVoiceTurn({ actor: caregiver, providers, input: { text: "BP tablet vesukunna" }, idempotencyKey: "u1", now: MORNING })).rejects.toMatchObject({ status: 403 });
    expect(await pendingRows()).toHaveLength(0);
    expect(await getDb().select().from(schema.medicationReports).where(and(eq(schema.medicationReports.status, "taken")))).toHaveLength(0);
  });
});

describe("language switching and the voice path", () => {
  it("Telugu typed: Telugu question, Telugu confirmation word works, Telugu record sentence", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    const q = await say(elder, providers, "నేను ఉదయం BP టాబ్లెట్ వేసుకున్నా", "te1", MORNING);
    expect(reply(q)).toBe("ఈ ఉదయం BP tablet వేసుకున్నారని రాసుకోమంటారా?");
    const done = await say(elder, providers, "అవును", "te2", MORNING);
    expect(done).toMatchObject({ care: { kind: "recorded" } });
    expect(reply(done)).toBe("సరేనండి, గుర్తు పెట్టుకున్నాను.");
    expect(await active()).toHaveLength(1);
  });

  it("spoken Hindi (speech recognition result): Hindi question, Hindi yes, then an English question gets an English answer from the same record", async () => {
    const { elder } = await household();
    const heard = ["मैंने सुबह BP tablet ले ली", "हाँ जी", "did I take my BP tablet?"];
    let n = 0;
    const base = stubProviders([model("ठीक है।", bp), model("Sure.", { action: "query_medication", medication: "BP tablet", range: "today" })]).providers;
    const providers: VoiceProviders = { ...base, stt: { transcribe: async () => ({ text: heard[n], languageCode: n < 2 ? "hi-IN" : "en-IN", languageProbability: 0.9 }) } };
    const wav = new Uint8Array(100);
    const run = async (key: string) => { const r = await runVoiceTurn({ actor: elder, providers, input: { wav }, idempotencyKey: key, now: MORNING }); n++; return r; };
    expect(reply(await run("hi1"))).toBe("आज सुबह की BP tablet ले ली, ऐसा लिख लूँ?");
    expect(reply(await run("hi2"))).toBe("ठीक है जी, लिख लिया।");
    expect(reply(await run("hi3"))).toBe("You told me you took your BP tablet this morning, at 8:15.");
    expect(await active()).toHaveLength(1);
  });
});

describe("when the model forgets the care part", () => {
  it("a question about a medicine is answered from the records, never from the chat", async () => {
    const { elder } = await household();
    // The model "answers" from memory and adds no care object: the system must still use the records.
    const { providers } = stubProviders([model("Yes, you took it this morning, I am sure.")]);
    const out = await say(elder, providers, "did I take my BP tablet?", "mf1", MORNING);
    expect(out).toMatchObject({ care: { kind: "answered" } });
    expect(reply(out)).toContain("You haven't told me anything about your BP tablet this morning");
    expect(reply(out)).not.toMatch(/I am sure/);
  });

  it("a medicine named without a care object triggers one narrow follow-up, and still needs a yes", async () => {
    const { elder } = await household();
    const { providers, log } = stubProviders([model("Oh, achha..."), JSON.stringify({ action: "report_medication", medication: "BP tablet", status: "not_taken" })]);
    const out = await say(elder, providers, "Actually I did not take the BP tablet", "mf2", MORNING);
    expect(log.calls).toBe(2);
    expect(out).toMatchObject({ care: { kind: "confirmation_needed", detail: { status: "not_taken" } } });
    expect(await reports()).toHaveLength(0);
  });

  it("if that follow-up fails, the turn still succeeds, AVoiceAway asks plainly, and nothing is proposed", async () => {
    const { elder } = await household();
    let calls = 0;
    const base = stubProviders([model("Oh, achha...")]).providers;
    const providers: VoiceProviders = { ...base, chat: { reply: async () => { if (++calls === 1) return model("Oh, achha..."); throw new ProviderError("gemini", "unavailable", "busy"); } } };
    const out = await say(elder, providers, "my BP tablet is almost finished", "mf3", MORNING);
    expect(out).toMatchObject({ status: "ok", care: { kind: "clarify", detail: { reason: "care_check_failed" } } }); // asked plainly, nothing recorded
    expect(await pendingRows()).toHaveLength(0);
  });

  it("no follow-up for hypotheticals or other people, which saves a model call", async () => {
    const { elder } = await household();
    const { providers, log } = stubProviders([model("సరే.")]);
    await say(elder, providers, "my husband takes his BP tablet at night", "mf4", MORNING);
    expect(log.calls).toBe(1);
  });
});
