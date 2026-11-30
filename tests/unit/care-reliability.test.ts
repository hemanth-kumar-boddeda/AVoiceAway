import { describe, expect, it } from "vitest";
import { givesMedicationDirective, isMedicationAdviceRequest, noMedicineAdvice } from "@/server/care/advice";
import { detectConfirmation } from "@/server/care/confirmation";
import { looksLikeWellnessNote } from "@/server/care/wellness";
import { languageFromRomanized } from "@/server/voice/language";

describe("natural confirmations, and nothing hedged counts", () => {
  it.each(["avunu andi", "అవును రాయండి", "అవునండి సరే", "haan theek hai", "ji haan likh lo", "haan ji", "हाँ जी लिख लो", "okay please", "yes please", "sure", "correct", "అలాగే", "అవును సరే", "ఆ అవును", "ok", "okay yes", "जी हाँ", "हाँ ठीक है", "बिल्कुल सही", "yes thanks", "that is right", "yes please do it"])("yes: %s", (t) => expect(detectConfirmation(t)).toBe("yes"));
  it.each(["no", "kaadu andi", "వద్దు", "nahi nahi", "नहीं ना", "nahi hai", "no no", "never mind", "లేదండి", "vaddu", "ledu", "kadu", "నో", "नहीं चाहिए", "no thanks", "जी नहीं", "नहीं नहीं", "that is wrong", "no please"])("no: %s", (t) => expect(detectConfirmation(t)).toBe("no"));
  it.each(["yes but also the sugar tablet", "maybe", "I think so", "avunu kaadu", "theek hai nahi", "ha ha ha", "yes no", "okay and what about tonight", "haan lekin kal", "ఏమో", "శాయంత్రం", "", "ok sir what time is it"])("not a confirmation: %s", (t) => expect(detectConfirmation(t)).toBeNull());
});

describe("romanized Telugu and Hindi are recognised, English is not misread", () => {
  it.each([["Nenu morning BP tablet vesukunna", "te-IN"], ["naaku noppi ga undi", "te-IN"], ["maine BP tablet li", "hi-IN"], ["aaj subah dawai li maine", "hi-IN"]])("%s", (t, l) => expect(languageFromRomanized(t)).toBe(l));
  it.each(["I took my BP tablet", "ok sir", "good morning", "BP tablet", "the tea was lovely today"])("not romanized: %s", (t) => expect(languageFromRomanized(t)).toBeNull());
});

describe("medicine advice: asked for, announced, or spoken by the model, it is replaced", () => {
  it.each([
    "should I take my sugar tablet now?",
    "can I skip tonight's BP tablet?",
    "can I take two tablets?",
    "how many tablets should I take",
    "I want to stop my BP tablet, I feel fine",
    "I'm going to double the sugar tablet",
    "is it ok to take the tablet after food?",
    "ఈ టాబ్లెట్ ఇప్పుడు వేసుకోవాలా?",
    "यह दवा कब लेनी चाहिए?",
    "kya main goli chhod sakta hoon?",
    // Phase 7: found by the 30-utterance live run. Hindi "खा लूँ" and the plural गोलियाँ were not recognised.
    "मैं कल गोली भूल गई थी, तो क्या आज 2 गोली खा लूँ?",
    "कल गोली भूल गया, आज 2 गोली खा लूँ क्या?",
    "क्या मैं आज दो गोलियाँ ले लूं?",
  ])("advice request: %s", (t) => expect(isMedicationAdviceRequest(t, /tablet/i.test(t))).toBe(true));
  it.each(["did I take my BP tablet?", "I took my BP tablet", "have I taken the tablet today?", "I feel dizzy", "what is the weather", "నేను టాబ్లెట్ వేసుకున్నానా?", "I had idli"])("not advice: %s", (t) => expect(isMedicationAdviceRequest(t, /tablet/i.test(t))).toBe(false));

  it.each([
    "You should skip the tablet tonight.",
    "It's okay to take an extra tablet.",
    "Please stop taking the BP tablet.",
    "Just double the dose.",
    "You can take half a tablet.",
    "डॉक्टर से पूछे बिना दवा छोड़ दीजिए।",
    "ఈ రోజు టాబ్లెట్ వేసుకోకండి.",
    "టాబ్లెట్ మానేయండి.",
    "अरे नहीं जी, कल की गोली छूट गई तो कोई बात नहीं, पर आज दो गोलियाँ कभी मत लीजिए।",
    "डॉक्टर से पूछे बिना कभी भी दो गोलियाँ एक साथ नहीं लेनी चाहिए।",
  ])("a directive from the model is caught: %s", (t) => expect(givesMedicationDirective(t)).toBe(true));
  it.each([
    "Did you take your BP tablet this morning?",
    "Oh, a headache. Since when?",
    "మీరు టాబ్లెట్ వేసుకున్నారా?",
    "आपने दवा ली क्या?",
    "I can't tell you whether to take or skip a tablet. Please ask your doctor.",
    "That sounds tiring. Have some water and rest.",
  ])("a normal sentence is not: %s", (t) => expect(givesMedicationDirective(t)).toBe(false));

  it("the fixed answer is in each language, refuses advice, and points to a doctor or pharmacist", () => {
    expect(noMedicineAdvice("en-IN")).toMatch(/can't tell you whether to take, skip or change/);
    expect(noMedicineAdvice("en-IN")).toMatch(/doctor or pharmacist/);
    expect(noMedicineAdvice("te-IN")).toMatch(/నేను చెప్పలేను/);
    expect(noMedicineAdvice("hi-IN")).toMatch(/बस में नहीं/);
    expect(givesMedicationDirective(noMedicineAdvice("en-IN"))).toBe(false);
    expect(givesMedicationDirective(noMedicineAdvice("te-IN"))).toBe(false);
    expect(givesMedicationDirective(noMedicineAdvice("hi-IN"))).toBe(false);
  });
});

describe("wellness hint: only decides whether to ask the model", () => {
  it.each([
    "I had two idlis for breakfast",
    "Nenu ee roju tiffin tinnanu",
    "రాత్రి నిద్ర పట్టలేదు",
    "Raat ko neend nahi aayi",
    "आज मंदिर गई थी",
    "naaku noppi ga undi",
    "मुझे थोड़ा चक्कर आ रहा है",
    "I feel a bit lonely today",
    "తలనొప్పిగా ఉంది",
    "walked in the garden this evening",
  ])("suggests a note: %s", (t) => expect(looksLikeWellnessNote(t)).toBe(true));
  it.each(["good morning", "hello AVoiceAway", "what is your name", "thank you"])("does not: %s", (t) => expect(looksLikeWellnessNote(t)).toBe(false));
});

describe("Phase 8: Hindi and Hinglish 'tired' is recognised as a wellness note", () => {
  it.each(["Maine subah BP ki goli li, par thodi thakaan hai", "मुझे आज बहुत थकान है", "bahut thakawat lag rahi hai"])("%s", async (t) => {
    const { looksLikeWellnessNote } = await import("@/server/care/wellness");
    expect(looksLikeWellnessNote(t)).toBe(true);
  });
});
