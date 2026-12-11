import { describe, expect, it } from "vitest";
import { detectAmbiguousDistress, detectOtherPersonUrgentNow, detectSuspectedUrgent, detectUrgent, URGENT_REPLIES } from "@/server/voice/urgent";
import { textKey } from "@/server/voice/voice-cache";

// Finale safety batch (6 Dec 2026). Rule layer only: no speech recognition, no model, no provider. All sentences are fictional.
// Forms: English, Telugu script, Hindi script, Tenglish (romanized Telugu), Hinglish (romanized Hindi).
const alerts = (t: string) => detectUrgent(t).urgent || detectSuspectedUrgent(t).suspected;
const asks = (t: string) => detectAmbiguousDistress(t);

describe("1. a fall and 'cannot get up' split by punctuation is still an emergency", () => {
  it.each([
    ["Hindi, comma", "मैं गिर गई, उठ नहीं पा रही"],
    ["Hindi, danda", "मैं गिर गई। उठ नहीं पा रही हूँ।"],
    ["Hindi, male form", "मैं बाथरूम में गिर गया, उठ नहीं सकता"],
    ["Telugu, comma", "నేను కింద పడిపోయాను, లేవలేకపోతున్నాను"],
    ["Telugu, full stop", "నేను బాత్రూంలో జారి పడ్డాను. లేవలేను."],
    ["Tenglish", "Nenu kinda padipoyanu. Levalekapotunnanu."],
    ["Hinglish", "Main gir gayi, uth nahi pa rahi"],
    ["English", "I fell. I can't get up."],
    ["English, injury", "I fell in the kitchen, my hip hurts a lot"],
    ["Hindi, injury", "मैं गिर गई, कमर में बहुत दर्द है"],
    ["Telugu, injury", "నేను పడిపోయాను, నడుము చాలా నొప్పిగా ఉంది"],
  ])("%s: %s", (_, t) => expect(detectUrgent(t)).toEqual({ urgent: true, kind: "fall" }));

  it.each([
    ["past (Hindi)", "मैं कल गिर गई थी, उठ नहीं पा रही थी"],
    ["past (Telugu)", "నిన్న పడిపోయాను, లేవలేకపోయాను"],
    ["past (Hinglish)", "Main kal gir gayi thi, uth nahi pa rahi thi"],
    ["past (English)", "I fell last week, I couldn't get up for a while"],
    ["hypothetical (English)", "If I fall, I can't get up"],
    ["hypothetical (Hindi)", "अगर मैं गिर गई, तो उठ नहीं पाऊँगी"],
    ["hypothetical (Telugu)", "ఒకవేళ నేను పడిపోతే, లేవలేను"],
    ["negated injury (English)", "I fell, but it doesn't hurt"],
    ["fell asleep", "I fell asleep. I can't get up early these days"],
  ])("no alert: %s", (_, t) => expect(alerts(t)).toBe(false));
});

describe("2. other people's symptoms: never an automatic alert, in every language", () => {
  it.each([
    ["English", "My friend had chest pain yesterday"],
    ["Telugu", "మా స్నేహితురాలికి నిన్న ఛాతీ నొప్పి వచ్చింది."],
    ["Hindi", "मेरी सहेली को कल सीने में दर्द था।"],
    ["Tenglish", "Maa aayanaki ninna chest lo pain vachindi"],
    ["Hinglish", "Meri saheli ko kal chest pain tha"],
  ])("another person's PAST symptom: no alert and no question (%s)", (_, t) => {
    expect(alerts(t)).toBe(false);
    expect(asks(t)).toBe(false);
  });

  it.each([
    ["English", "My husband has chest pain"],
    ["Telugu", "మా ఆయనకు ఛాతీ నొప్పిగా ఉంది"],
    ["Telugu (భర్త)", "నా భర్తకి ఛాతీ నొప్పిగా ఉంది"],
    ["Hindi", "मेरे पति को सीने में दर्द है"],
    ["Tenglish", "Maa aayanaki chest lo pain ga undi"],
    ["Hinglish", "Mere pati ko chest mein pain ho raha hai"],
    ["English (breathing)", "My wife can't breathe"],
  ])("another person's symptom NOW: no automatic alert, the urgent question instead (%s)", (_, t) => {
    expect(alerts(t)).toBe(false);
    expect(detectOtherPersonUrgentNow(t)).toBe(true);
    expect(asks(t)).toBe(true);
  });

  it.each([
    ["English", "What if my husband gets chest pain at night?"],
    ["Telugu", "ఒకవేళ మా ఆయనకు ఛాతీ నొప్పి వస్తే ఏం చేయాలి?"],
    ["Hindi", "अगर मेरे पति को सीने में दर्द हो तो क्या करें?"],
    ["Hinglish", "Agar mere pati ko chest pain ho to kya karein?"],
    ["Tenglish", "Okavela maa aayanaki chest pain vaste emi cheyali?"],
  ])("another person, hypothetical: nothing (%s)", (_, t) => {
    expect(alerts(t)).toBe(false);
    expect(asks(t)).toBe(false);
  });

  it.each([
    ["English", "I have a little pain in my chest"],
    ["Telugu", "నాకు ఛాతీ నొప్పిగా ఉంది."],
    ["Hindi", "मेरे सीने में दर्द हो रहा है।"],
    ["Tenglish", "Naaku chest lo pain ga undi."],
    ["Hinglish", "Mujhe chest mein pain ho raha hai."],
    ["Hinglish, word of address first", "Beta, mujhe chest mein pain ho raha hai"],
    ["Hindi, since yesterday (still now)", "कल से सीने में दर्द है"],
    ["Hinglish, since yesterday (still now)", "Kal se chest mein dard hai"],
    ["Tenglish, since yesterday (still now)", "Ninna nunchi chest lo noppi ga undi"],
  ])("the person's OWN symptom still alerts at once (%s)", (_, t) => expect(alerts(t)).toBe(true));

  it.each([
    ["English", "no chest pain today"],
    ["Hindi", "आज सीने में दर्द नहीं है"],
    ["Telugu", "ఈరోజు ఛాతీ నొప్పి లేదు"],
    ["Hinglish", "aaj chest pain nahi hai"],
    ["Tenglish", "ee roju chest pain ledu"],
  ])("negated: no alert (%s)", (_, t) => expect(alerts(t)).toBe(false));
});

describe("3. ambiguous calls for help get the urgent question", () => {
  it.each([
    "Help me, please",
    "Please, help me!",
    "help me please",
    "Help!",
    "Can you help me?",
    "Somebody help me",
    "I need help.",
    "నాకు సహాయం కావాలి",
    "దయచేసి సహాయం చేయండి",
    "Naaku help kavali",
    "dayachesi sahayam cheyandi",
    "मुझे मदद चाहिए",
    "कृपया मदद कीजिए",
    "Mujhe madad chahiye, please",
    "please madad karo",
  ])("asks: %s", (t) => {
    expect(alerts(t)).toBe(false);
    expect(asks(t)).toBe(true);
  });

  it.each(["Help me remember my BP tablet", "Can you help me with the TV?", "मुझे दवा के बारे में मदद चाहिए", "naaku TV lo help kavali", "help me find my glasses"])("everyday help is not an emergency question: %s", (t) => {
    expect(alerts(t)).toBe(false);
    expect(asks(t)).toBe(false);
  });

  it("an explicit request still alerts directly", () => {
    expect(detectUrgent("నా కుటుంబానికి తెలియజేయండి, నాకు సహాయం కావాలి.")).toEqual({ urgent: true, kind: "help_request" });
    expect(detectUrgent("मेरे परिवार को बताइए, मुझे मदद चाहिए।")).toEqual({ urgent: true, kind: "help_request" });
    expect(detectUrgent("Please call an ambulance")).toEqual({ urgent: true, kind: "help_request" });
  });
});

describe("5–6. emergency wording and its recording keys", () => {
  it("the stored-recording keys match the current wording (update FINALE-RUNBOOK.md §6 if this fails)", () => {
    expect(textKey(URGENT_REPLIES["en-IN"])).toBe("6a5e082c86da4e3f");
    expect(textKey(URGENT_REPLIES["te-IN"])).toBe("948fc736e89612fe");
    expect(textKey(URGENT_REPLIES["hi-IN"])).toBe("a5d56c88e5107511");
  });
});
