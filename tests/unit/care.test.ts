import { describe, expect, it } from "vitest";
import { detectConfirmation, gateCare, inferQuery, parseCare } from "@/server/care/intent";
import { displayName, matchMedication, type Med } from "@/server/care/medications";
import { phrases, when } from "@/server/care/phrases";
import { addDays, localDate, slotForHour, spokenClock } from "@/server/care/time";

const meds: Med[] = [
  { id: "bp", name: "Amlodipine (synthetic)", aliases: ["BP tablet", "BP goli"], slots: ["morning"] },
  { id: "sugar", name: "Metformin (synthetic)", aliases: ["sugar tablet", "sugar goli"], slots: ["morning", "night"] },
];

describe("detectConfirmation: only a plain yes or no counts", () => {
  it.each(["yes", "Yes.", "okay", "అవును", "సరే", "avunu", "haan", "हाँ जी", "ठीक है", "हां"])("yes: %s", (t) => expect(detectConfirmation(t)).toBe("yes"));
  it.each(["no", "nope", "కాదు", "వద్దు", "kaadu", "nahi", "नहीं", "गलत"])("no: %s", (t) => expect(detectConfirmation(t)).toBe("no"));
  it.each(["yes but I also had sugar tablet", "I think maybe", "", "hmm", "no no wait I took it yesterday evening", "tomorrow"])("not a confirmation: %s", (t) => expect(detectConfirmation(t)).toBeNull());
});

describe("parseCare: the model's proposal is validated", () => {
  it("accepts a valid proposal and rejects anything malformed or 'none'", () => {
    expect(parseCare({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" })).toMatchObject({ status: "taken" });
    expect(parseCare({ action: "none" })).toBeNull();
    expect(parseCare({ action: "delete_everything" })).toBeNull();
    expect(parseCare({ action: "report_medication", status: "ingested" })).toBeNull(); // there is no "verified/ingested" state
    expect(parseCare({ action: "report_medication", slot: "midnight", status: "taken" })).toBeNull();
    expect(parseCare("take the tablet")).toBeNull();
    expect(parseCare(undefined)).toBeNull();
  });
});

describe("gateCare: words beat the model", () => {
  const report = (status: "taken" | "not_taken" = "taken") => ({ action: "report_medication" as const, medication: "BP tablet", status });
  it("passes an ordinary first-person report", () => {
    expect(gateCare("Nenu BP tablet vesukunna", report()).care).not.toBeNull();
    expect(gateCare("मैंने BP tablet ले ली", report()).care).not.toBeNull();
    expect(gateCare("I took my BP tablet", report()).care).not.toBeNull();
  });
  it.each(["Nenu BP tablet vesukoledu", "నేను BP టాబ్లెట్ వేసుకోలేదు", "मैंने BP tablet नहीं ली", "I didn't take my BP tablet", "I haven't taken my BP tablet"])("a negation overrides 'taken': %s", (t) => {
    expect(gateCare(t, report())).toEqual({ care: null, clarifyStatus: true });
  });
  it.each(["should I take my BP tablet now", "if I take the BP tablet will it help", "my husband took his BP tablet", "remind me about the BP tablet"])("not a report: %s", (t) => {
    expect(gateCare(t, report()).care).toBeNull();
  });
  it("a question is a lookup, never a write", () => {
    expect(gateCare("did I take my BP tablet?", report()).care).toMatchObject({ action: "query_medication" });
    expect(gateCare("నేను BP టాబ్లెట్ వేసుకున్నానా?", report()).care).toMatchObject({ action: "query_medication" });
  });
  it("a report with no status is asked about, not guessed", () => {
    expect(gateCare("BP tablet", { action: "report_medication", medication: "BP tablet" })).toEqual({ care: null, clarifyStatus: true });
  });
  it("a wellness note needs a kind and a label", () => {
    expect(gateCare("I have a headache", { action: "report_wellness", kind: "symptom", label: "headache" }).care).not.toBeNull();
    expect(gateCare("I have a headache", { action: "report_wellness", kind: "symptom" }).care).toBeNull();
  });
});

describe("matchMedication: a hint, never a guess", () => {
  it("uses names the person said, and the model's reference only when it agrees", () => {
    expect(matchMedication(meds, "BP tablet", "I took my BP tablet")).toEqual({ med: meds[0] });
    expect(matchMedication(meds, "sugar tablet", "Nenu sugar goli vesukunna")).toEqual({ med: meds[1] });
    expect(matchMedication(meds, "BP tablet", "నేను BP టాబ్లెట్ వేసుకున్నా")).toEqual({ med: meds[0] }); // model-only reference, then confirmed aloud
  });
  it("asks when the model contradicts the person's words, when both are named, or when nothing is clear", () => {
    expect(matchMedication(meds, "BP tablet", "I took my sugar tablet")).toMatchObject({ med: null, reason: "ambiguous" });
    expect(matchMedication(meds, null, "BP tablet and sugar tablet both")).toMatchObject({ med: null, reason: "ambiguous" });
    expect(matchMedication(meds, null, "I took my tablet")).toMatchObject({ med: null, reason: "none" });
    expect(matchMedication(meds, "vitamin x", "I took my vitamin")).toMatchObject({ med: null, reason: "none" });
  });
  it("speaks the household's name for a medicine, not the demo label", () => {
    expect(displayName(meds[0])).toBe("BP tablet");
    expect(displayName({ ...meds[0], aliases: [] })).toBe("Amlodipine");
  });
});

describe("household time", () => {
  it("uses the household clock for the date, so a late-night report lands on the right day", () => {
    const lateIst = new Date("2026-11-28T19:00:00Z"); // 00:30 on 29 Nov in India
    expect(localDate(lateIst, "Asia/Kolkata")).toBe("2026-11-29");
    expect(localDate(lateIst, "UTC")).toBe("2026-11-28");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("names the time of day and speaks the time", () => {
    expect([5, 11, 12, 15, 16, 19, 20, 4].map(slotForHour)).toEqual(["morning", "morning", "afternoon", "afternoon", "evening", "evening", "night", "night"]);
    expect(spokenClock(new Date("2026-11-28T02:45:00Z"), "Asia/Kolkata")).toEqual({ slot: "morning", text: "8:15" });
    expect(spokenClock(new Date("2026-11-28T15:30:00Z"), "Asia/Kolkata")).toEqual({ slot: "night", text: "9:00" });
  });
});

describe("spoken sentences are truthful in every language", () => {
  const langs = ["te-IN", "hi-IN", "en-IN"] as const;
  it("every sentence is about what the person told AVoiceAway, and none says verified, missed or confirmed by AVoiceAway", () => {
    for (const l of langs) {
      const all = [
        phrases.confirm(l, "BP tablet", "taken", when(l, "today", "morning")),
        phrases.confirm(l, "BP tablet", "not_taken", when(l, "yesterday", "night")),
        phrases.confirmChange(l, "BP tablet", "taken", when(l, "today", "morning")),
        phrases.heardTaken(l, "BP tablet", when(l, "today", "morning"), "8:15"),
        phrases.heardNotTaken(l, "BP tablet", when(l, "today", "morning")),
        phrases.heardNothing(l, "BP tablet", when(l, "today", "morning")),
        phrases.noNoteMeansNothing(l),
        phrases.recorded(l),
      ];
      for (const t of all) expect(t).not.toMatch(/verified|missed|confirmed|తప్పిపోయ|छूट|मिस/i);
      expect(phrases.confirm(l, "BP tablet", "taken", "x")).toContain("BP tablet");
    }
  });
  it("a missing note is explicitly not a missed dose", () => {
    expect(phrases.noNoteMeansNothing("en-IN")).toMatch(/doesn't mean you didn't take it/);
    expect(phrases.noNoteMeansNothing("hi-IN")).toMatch(/नहीं ली/);
    expect(phrases.noNoteMeansNothing("te-IN")).toMatch(/వేసుకోలేదని కాదు/);
  });
  it("the confirmation question names the medicine, the day and time, and what will be written", () => {
    expect(phrases.confirm("en-IN", "BP tablet", "taken", when("en-IN", "today", "morning"))).toBe("Shall I note that you took your BP tablet this morning?");
    expect(phrases.confirm("en-IN", "sugar tablet", "not_taken", when("en-IN", "yesterday", "night"))).toBe("Shall I note that you did not take your sugar tablet last night?");
    expect(phrases.confirm("te-IN", "BP tablet", "taken", when("te-IN", "today", "morning"))).toBe("ఈ ఉదయం BP tablet వేసుకున్నారని రాసుకోమంటారా?");
    expect(phrases.confirm("hi-IN", "BP tablet", "taken", when("hi-IN", "yesterday", "morning"))).toBe("कल सुबह की BP tablet ले ली, ऐसा लिख लूँ?");
  });
});

describe("inferQuery: history questions only", () => {
  it.each(["did I take my BP tablet?", "have I taken my tablet today?", "నేను BP టాబ్లెట్ వేసుకున్నానా?", "क्या मैंने BP tablet ली?"])("history: %s", (t) => expect(inferQuery(t, true)).toMatchObject({ action: "query_medication" }));
  it("yesterday is picked up", () => expect(inferQuery("did I take my tablet yesterday?", true)).toMatchObject({ range: "yesterday" }));
  it.each(["should I take my sugar tablet now?", "can I take two tablets?", "when should I take the BP tablet?", "how many tablets should I take?", "వేసుకోవాలా?", "मुझे कब लूँ दवा?"])("advice is not a lookup: %s", (t) => expect(inferQuery(t, true)).toBeNull());
  it("a statement is not a question", () => expect(inferQuery("I took my tablet", true)).toBeNull());
});
