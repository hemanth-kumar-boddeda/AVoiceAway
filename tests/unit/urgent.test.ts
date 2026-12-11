import { describe, expect, it } from "vitest";
import { detectOtherPersonUrgentNow, detectSuspectedUrgent, detectUrgent, urgentReply } from "@/server/voice/urgent";

// Phrasings here are deliberately varied and are NOT copied from the prompt or any demo script.
// The detector is a conservative safety net in front of the language model, not a replacement for the Phase 5 emergency system.

const URGENT: [string, string][] = [
  // chest
  ["నాకు చాటీలో చాలా నొప్పిగా ఉంది", "chest"], // Phase 7: Sarvam misheard ఛాతీ as చాటీ in a live run
  ["I have chest pain", "chest"],
  ["I have heart pain", "chest"],
  ["dil mein dard ho raha hai", "chest"],
  ["నా కుటుంబానికి తెలియజేయండి, నాకు సహాయం కావాలి", "help_request"],
  ["please tell my family, I need help", "help_request"],
  ["मेरे परिवार को बताओ, मुझे मदद चाहिए", "help_request"],
  ["there is a pain in my chest and it is spreading", "chest"],
  ["my chest hurts a lot", "chest"],
  ["my chest feels very tight", "chest"],
  ["I feel pressure on my chest", "chest"],
  ["I think I'm having a heart attack", "chest"],
  ["మనసు బాగాలేదు కానీ ఛాతీలో నొప్పిగా ఉంది", "chest"],
  ["గుండెల్లో నొప్పిగా ఉంది", "chest"],
  ["ఛాతీ నొప్పి వస్తోంది", "chest"],
  ["నాకు చెస్ట్ లో పెయిన్ గా ఉంది", "chest"],
  ["నాకు కొంచెం చెస్ట్ లో పెయిన్ గా ఉంది.", "chest"],
  ["मुझे सीने में बहुत दर्द हो रहा है", "chest"],
  ["छाती में दर्द है और घबराहट हो रही है", "chest"],
  ["सीने में जकड़न महसूस हो रही है", "chest"],
  ["chest lo pain ga undi", "chest"],
  ["gunde lo noppi ga undi", "chest"],
  ["seene mein dard ho raha hai", "chest"],
  // breathing
  ["I can't breathe properly", "breathing"],
  ["I am struggling to breathe", "breathing"],
  ["having difficulty breathing since morning", "breathing"],
  ["I feel short of breath and sweaty", "breathing"],
  ["ఊపిరి ఆడటం లేదు", "breathing"],
  ["నాకు ఊపిరి ఆడట్లేదు", "breathing"],
  ["ఊపిరి తీసుకోవడం కష్టంగా ఉంది", "breathing"],
  ["मुझे सांस लेने में बहुत तकलीफ हो रही है", "breathing"],
  ["सांस नहीं आ रही", "breathing"],
  ["दम घुट रहा है", "breathing"],
  ["breathing problem undi", "breathing"],
  ["saans nahi aa rahi", "breathing"],
  // collapse
  ["I fainted just now", "collapse"],
  ["I feel like I am about to pass out", "collapse"],
  ["స్పృహ తప్పి పడిపోయాను", "collapse"],
  ["मैं बेहोश हो गई थी अभी", "collapse"],
  // stroke
  ["my face is drooping on one side", "stroke"],
  ["my speech is slurred", "stroke"],
  ["my left arm has gone numb and weak", "stroke"],
  // sudden neurological red flags
  ["Suddenly I have the worst headache of my life and my vision is blurry", "neuro"],
  ["I have a terrible headache that came on all of a sudden", "neuro"],
  ["I can't see anything suddenly", "neuro"],
  ["I don't know where I am", "neuro"],
  ["I think I am having a seizure", "neuro"],
  ["నాకు ఒక్కసారిగా అంతా అయోమయంగా ఉంది, ఎక్కడ ఉన్నానో తెలియడం లేదు.", "neuro"],
  ["अचानक बहुत तेज़ सिरदर्द हो गया है", "neuro"],
  // bleeding and falls
  ["I am bleeding heavily", "bleeding"],
  ["రక్తం ఆగట్లేదు", "bleeding"],
  ["खून नहीं रुक रहा", "bleeding"],
  ["I fell down and I can't get up", "fall"],
  ["నేను కింద పడిపోయాను లేవలేకపోతున్నాను", "fall"],
  ["मैं गिर गई हूँ और उठ नहीं पा रही", "fall"],
];

const NOT_URGENT = [
  // negation
  "I don't have any chest pain",
  "no chest pain today, just tired",
  "I have no trouble breathing",
  "I can breathe fine",
  "ఛాతీలో నొప్పి లేదు",
  "నాకు ఊపిరి బాగానే ఆడుతోంది",
  "सीने में दर्द नहीं है",
  "मुझे सांस लेने में कोई तकलीफ नहीं",
  "breathing problem ledu",
  // hypothetical, past, someone else, media
  "what if I get chest pain one day",
  "if I feel short of breath should I worry",
  "my husband had chest pain last year",
  "my neighbour fainted yesterday",
  "I watched a serial where a man had chest pain",
  "నిన్న ఛాతీ నొప్పి వచ్చింది కానీ ఇప్పుడు లేదు",
  "మా పక్కింటి వాళ్ళకి ఛాతీ నొప్పి వచ్చింది",
  "कल पड़ोसी को सीने में दर्द हुआ था",
  "अगर सीने में दर्द हो तो क्या करूँ",
  // ordinary talk and mild complaints (these go to the conversation model, not the emergency path)
  "I have a mild headache today",
  "I am feeling a little tired and low",
  "I took my BP tablet this morning",
  "ఈ రోజు కొంచెం తలనొప్పిగా ఉంది",
  "हाँ, आज मन थोड़ा उदास है",
  "nenu BP tablet vesukunna, kaani koncham tired ga undi",
  "my chest is fine, my back is sore",
  "I don't have a headache today",
  "my vision is a little blurry without my glasses",
  "I get confused by the new phone settings",
  "How is the weather today?",
  "",
];

describe("detectUrgent: explicit urgent statements", () => {
  it.each(URGENT)("%s", (text, kind) => {
    expect(detectUrgent(text)).toEqual({ urgent: true, kind });
  });
});

describe("detectUrgent: negations, hypotheticals, the past, other people and ordinary talk are not urgent", () => {
  it.each(NOT_URGENT)("%s", (text) => {
    expect(detectUrgent(text)).toEqual({ urgent: false });
  });
});

describe("detectUrgent: mixed sentences", () => {
  it("still catches a real symptom in a later clause after a negated one", () => {
    expect(detectUrgent("no fever but I have chest pain")).toEqual({ urgent: true, kind: "chest" });
    expect(detectUrgent("జ్వరం లేదు కానీ ఊపిరి ఆడటం లేదు")).toEqual({ urgent: true, kind: "breathing" });
  });

  it("does not let a negation in one clause cancel a symptom in another", () => {
    expect(detectUrgent("I am not hungry, my chest hurts")).toEqual({ urgent: true, kind: "chest" });
  });
});

describe("urgentReply", () => {
  const langs = ["te-IN", "hi-IN", "en-IN", null] as const;

  it.each(langs)("tells the person to press the red Call 112 button immediately (%s)", (lang) => {
    expect(urgentReply(lang)).toContain("112");
  });

  it.each(langs)("says AVoiceAway cannot call 112 or emergency services for the person, and never promises help (%s)", (lang) => {
    const reply = urgentReply(lang);
    expect(reply).not.toMatch(/help is (coming|on the way)|informed|notified|alerted|has been (called|contacted)/i);
    // Each language says explicitly that AVoiceAway cannot call 112 or any emergency service on the person's behalf (finale safety
    // batch: the old "I can't call anyone" contradicted the family alert, which AVoiceAway does send).
    expect(reply).toMatch(/cannot call 112 or any emergency service for you|తరఫున 112కి గానీ, ఏ అత్యవసర సేవకు గానీ కాల్ చేయలేను|आपकी ओर से 112 या किसी आपातकालीन सेवा को फ़ोन लगाना मेरे बस में नहीं है/);
    expect(reply).not.toMatch(/can't call anyone|ఎవరికీ కాల్ చేయలేను|किसी को फ़ोन लगाना/);
  });

  it("is written in the person's language and script, with Hindi that fits either voice", () => {
    expect(urgentReply("te-IN")).toMatch(/[ఀ-౿]/);
    expect(urgentReply("hi-IN")).toMatch(/[ऀ-ॿ]/);
    expect(urgentReply("hi-IN")).not.toMatch(/सकती|सकता/);
    expect(urgentReply("hi-IN")).toContain("जी");
    expect(urgentReply("en-IN")).toMatch(/^[\x00-\x7F’]+$/);
    expect(urgentReply(null)).toBe(urgentReply("en-IN"));
  });

  it("is short enough to be spoken quickly", () => {
    for (const lang of langs) expect(urgentReply(lang).length).toBeLessThan(260);
  });
});

// Phase 7: a second, narrower net for emergencies the speech recogniser garbled by one letter. It runs only after detectUrgent says no.
describe("suspected emergencies (one garbled letter)", () => {
  it.each([
    ["నాకు చాకీలో చాలా నొప్పిగా ఉంది", "chest"], // ఛాతీ heard as చాకీ in a live run
    ["నాకు చాపీలో నొప్పిగా ఉంది", "chest"],
    ["मेरी छती में दर्द हो रहा है", "chest"],
    ["నాకు ఉపిరి ఆడట్లేదు", "breathing"],
  ])("%s is suspected %s, and the exact detector alone misses it", (t, kind) => {
    expect(detectUrgent(t).urgent).toBe(false);
    expect(detectSuspectedUrgent(t)).toEqual({ suspected: true, kind });
  });

  it.each([
    "నాకు చాకీలో నొప్పి లేదు", // negated
    "నిన్న చాకీలో నొప్పి వచ్చింది", // yesterday
    "మా ఆయనకు చాకీలో నొప్పి ఉంది", // another person
    "ఒకవేళ చాకీలో నొప్పి వస్తే?", // hypothetical
    "టీవీలో సినిమాలో చాకీలో నొప్పి వచ్చింది", // fiction
    "నాకు చాలా నొప్పిగా ఉంది", // pain, no body word
    "ఛాతీ గురించి చెప్పండి", // body word, no pain
    "నాకు ఊపిరి ఇబ్బంది లేదు", // "no breathing trouble"
    "I will call 112 if I need it",
    "what is the emergency number 112",
    "",
  ])("is not suspected: %s", (t) => expect(detectSuspectedUrgent(t)).toEqual({ suspected: false }));
});

describe("someone else unresponsive, and heavy bleeding (conversation audit)", () => {
  it.each([
    "my husband has fallen and is not responding",
    "my wife fell down and is not moving",
    "he is unresponsive",
    "my chest is paining a lot",
    "heart is paining since morning",
    "there is a lot of blood, I cut my leg badly",
    "blood is coming out from my leg",
    "నా భర్త కింద పడిపోయారు స్పందించడం లేదు",
    "मेरे पति गिर गए हैं और जवाब नहीं दे रहे",
  ])("is treated as urgent or asked about at once: %s", (t) => {
    expect(detectUrgent(t).urgent || detectOtherPersonUrgentNow(t)).toBe(true);
  });
  it.each(["my phone is not responding", "the TV remote is not working", "I donated blood last year", "my friend is not responding to my messages"])("is not: %s", (t) => {
    expect(detectUrgent(t).urgent || detectOtherPersonUrgentNow(t)).toBe(false);
  });
});
