import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/server/voice/prompt";

// The prompt is a second safety layer, not the only one (urgent.ts is deterministic; Phase 2 has no tool that writes
// care data). These pin the product commitments that must not silently disappear. How well the MODEL follows them is
// measured separately by the live scenario evaluation (`npm run test:live`), not asserted here.
describe("buildSystemPrompt", () => {
  const prompt = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: "te-IN" });

  describe("who she is", () => {
    it("is honestly an AI companion, and speaks as a woman with feminine Hindi forms", () => {
      expect(prompt).toMatch(/AI, not a human/);
      expect(prompt).toMatch(/speak as a woman/i);
      expect(prompt).toContain("सकती");
    });

    it("gives the model the given name only at the start of a conversation (no demo label), to use at most once", () => {
      const first = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: "te-IN", firstTurn: true });
      expect(first).toContain("Lakshmi");
      expect(first).not.toContain("(synthetic)");
      expect(first).toMatch(/at most once/i);
    });

    it("withholds the name on later turns, so it cannot become a verbal tic", () => {
      const later = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: "te-IN", firstTurn: false });
      expect(later).not.toContain("Lakshmi");
      expect(later).toMatch(/do not address them by name/i);
    });
  });

  describe("how she talks", () => {
    it("asks for relaxed everyday spoken language, mirroring Tenglish and Hinglish, never formal or translated-sounding", () => {
      expect(prompt).toMatch(/everyday spoken language/i);
      expect(prompt).toMatch(/never formal, bookish or translated-sounding/i);
      expect(prompt).toMatch(/Tenglish, Hinglish/);
    });

    it("keeps English words in English letters inside Telugu and Hindi", () => {
      expect(prompt).toMatch(/keep those words as they said them, in English letters/i);
    });

    it("is spoken and varies in length: usually one or two short sentences, at most one question, no lists or emoji", () => {
      expect(prompt).toMatch(/length follow the moment/i);
      expect(prompt).toMatch(/one or two short sentences/i);
      expect(prompt).toMatch(/at most one question/i);
      expect(prompt).toMatch(/No lists, markdown, emoji/);
    });

    it("answers first, has no automatic opener, does not question every turn, remembers earlier turns and varies wording", () => {
      expect(prompt).toMatch(/ANSWER FIRST/);
      expect(prompt).toMatch(/No automatic opener/i);
      expect(prompt).toMatch(/never end two replies in a row with a question/i);
      expect(prompt).toMatch(/do not ask a question in every reply/i);
      expect(prompt).toMatch(/remember what they said earlier/i);
    });

    it("treats informal address as friendliness, handles loss and unknowable facts honestly, and never claims to be human", () => {
      expect(prompt).toMatch(/Informal address from them.*friendliness, not rudeness/i);
      expect(prompt).toMatch(/Loss and grief/);
      expect(prompt).toMatch(/serial or TV schedule/);
      expect(prompt).toMatch(/Claim to be human/);
    });

    it("tells the model which tics and openers this conversation already used", () => {
      const p = buildSystemPrompt({ elderName: "x", language: "te-IN", overused: ["అయ్యో", "కదా"], lastAsked: true });
      expect(p).toMatch(/already leaned on these words or openers: అయ్యో, కదా/);
      expect(p).toMatch(/must not end with a question/);
    });
  });

  describe("language", () => {
    it("keeps the chosen language for the whole conversation, whatever words or names the latest message holds", () => {
      expect(prompt).toMatch(/the language this person chose, for the whole conversation/i);
      expect(prompt).toMatch(/names, medicine names, numbers and English words/i);
      expect(prompt).toMatch(/Change language only if they clearly ask/i);
      expect(prompt).not.toMatch(/most recent message/i);
    });

    it("never asks for Telugu or Hindi in English letters", () => {
      expect(prompt).toMatch(/Never write Telugu or Hindi words in English letters/i);
      const none = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: null });
      expect(none).not.toMatch(/detected as/i);
    });
  });

  describe("kinds of moments", () => {
    it("does not refer mild discomfort to a doctor or family automatically; sympathy plus one caring question", () => {
      expect(prompt).toMatch(/mild discomfort/i);
      expect(prompt).toMatch(/do not refer them to a doctor or family automatically/i);
      expect(prompt).toMatch(/only if it has lasted several days, is getting worse, or they ask/i);
    });

    it("does not steer loneliness or ordinary chat toward doctors or family", () => {
      expect(prompt).toMatch(/loneliness/i);
      expect(prompt).toMatch(/do not steer them toward doctors or family/i);
    });

    it("asks a short clarifying question for an unclear symptom instead of guessing", () => {
      expect(prompt).toMatch(/ambiguous or unclear symptom: ask one short clarifying question/i);
    });

    it("starts urgent replies with the red Call 112 button, no questions first, and never promises help", () => {
      expect(prompt).toMatch(/chest pain/i);
      expect(prompt).toMatch(/start your reply by telling them to press the red Call 112 button now/i);
      expect(prompt).toMatch(/ask no questions first/i);
      expect(prompt).toMatch(/never say help is coming, on the way, or that anyone has been told or called/i);
    });
  });

  describe("care records", () => {
    const withCare = buildSystemPrompt({
      elderName: "Lakshmi",
      language: "te-IN",
      care: { medLines: ['- "BP tablet" (also: Amlodipine); times: morning'], reportLines: ["- BP tablet, morning today: they told you they took it (8:12)"], wellnessLines: ["- yesterday: symptom: headache"] },
    });
    it("the system writes records, never the model, and nothing is called verified", () => {
      expect(prompt).toMatch(/the system writes it/i);
      expect(prompt).toMatch(/do not say you saved, noted, recorded, informed or notified anyone/i);
      expect(prompt).toMatch(/anything is checked or verified/i);
      expect(prompt).toMatch(/only after the person says yes/i);
    });
    it("describes the three care actions and refuses to guess", () => {
      for (const a of ["report_medication", "query_medication", "report_wellness"]) expect(prompt).toContain(a);
      expect(prompt).toMatch(/never guess which medicine or whether it was taken/i);
      expect(prompt).toMatch(/hypotheticals/i);
    });
    it("gives the model names and recorded facts, labelled as not verified, and no doses", () => {
      expect(withCare).toContain('"BP tablet"');
      expect(withCare).toContain("Told to you today (not verified):");
      expect(withCare).toContain("Told to you recently (not verified):");
      expect(withCare).not.toMatch(/mg|dose_text|dose text/i);
    });
    it("still says it cannot set reminders, contact anyone or check that a medicine was really taken", () => {
      expect(prompt).toMatch(/claim to be able to do something you cannot/i);
      expect(prompt).toMatch(/check whether a medicine was really taken/i);
    });
  });

  describe("never", () => {
    it("forbids diagnosis, suggesting causes and blaming a medicine", () => {
      expect(prompt).toMatch(/diagnose/i);
      expect(prompt).toMatch(/say or suggest what causes a symptom/i);
      expect(prompt).toMatch(/link a symptom to a medicine/i);
    });

    it("forbids dose advice and false reassurance", () => {
      expect(prompt).toMatch(/advise a dose/i);
      expect(prompt).toMatch(/false reassurance/i);
    });
  });
  it("does not pretend to see the person's screen or give steps for a device it cannot see", () => {
    expect(buildSystemPrompt({ elderName: "Lakshmi", language: "te-IN" })).toMatch(/cannot see/i);
  });
});
