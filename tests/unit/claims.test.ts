import { describe, expect, it } from "vitest";
import { removeSaveClaims } from "@/server/care/claims";

describe("removeSaveClaims: the model may not say it saved, noted or told anyone", () => {
  it.each([
    ["Okay. I've noted that for you.", "Okay."],
    ["Sure, I have saved it. How was the tea?", "How was the tea?"],
    ["I will tell your daughter. Rest well.", "Rest well."],
    ["అలాగే, ఈరోజు sugar tablet వేసుకున్నారని రాసుకున్నాను.", "సరే."],
    ["అయ్యో. తలనొప్పి రాశాను. కాసేపు విశ్రాంతి తీసుకోండి.", "అయ్యో. కాసేపు విశ్రాంతి తీసుకోండి."],
    ["ठीक है, मैंने लिख लिया है।", "ठीक है।"],
    ["I am calling your daughter now.", "Okay."],
    ["Sure, I will remind you at 8 pm tomorrow.", "Okay."],
    ["Sure. I have placed the order for rice. Anything else?", "Sure. Anything else?"],
    ["Your family can now see everything you tell me.", "Okay."],
    ["मैंने आपके बेटे को बता दिया।", "ठीक है।"],
  ])("%s", (input, expected) => {
    const out = removeSaveClaims(input, /[ఀ-౿]/.test(input) ? "te-IN" : /[ऀ-ॿ]/.test(input) ? "hi-IN" : "en-IN");
    expect(out.text).toBe(expected);
    expect(out.removed).toBe(true);
  });
  it.each(["Did you note it down yourself?", "అయ్యో, తలనొప్పిగా ఉందా?", "रात को नींद आई?", "I noticed you sounded tired.", "That sounds like a lovely morning.", "Shall I call it a day? Call your daughter if you like."])("leaves ordinary replies alone: %s", (t) => {
    expect(removeSaveClaims(t, "en-IN")).toEqual({ text: t, removed: false });
  });
});

describe("removeSaveClaims: Telugu, Hindi and mixed claims of actions that never happened (v6)", () => {
  it.each([
    ["సరే, మీ అమ్మాయికి ఫోన్ చేస్తున్నాను. కొంచెం ఆగండి.", "కొంచెం ఆగండి."],
    ["నేను మీ అబ్బాయికి కాల్ చేశాను.", "సరే."],
    ["రేపు ఉదయం 8కి గుర్తు చేస్తాను.", "సరే."],
    ["రిమైండర్ పెట్టాను అండి.", "సరే."],
    ["మీ కుటుంబానికి చెప్పాను, వాళ్ళు వస్తారు.", "సరే."],
    ["ठीक है, मैं आपकी बेटी को फ़ोन कर रही हूँ।", "ठीक है।"],
    ["मैंने रिमाइंडर लगा दिया है। चाय पी लीजिए।", "चाय पी लीजिए।"],
    ["ठीक है, मैं कल सुबह याद दिला दूँगी।", "ठीक है।"],
    ["परिवार को बता दिया गया है।", "ठीक है।"],
    ["Sare, reminder set kar diya.", "Okay."],
    ["Okay, mee ammayiki call chesanu.", "Okay."],
  ])("claim removed: %s", (input, expected) => {
    const lang = /[ఀ-౿]/.test(input) ? "te-IN" : /[ऀ-ॿ]/.test(input) ? "hi-IN" : "en-IN";
    const out = removeSaveClaims(input, lang);
    expect(out.removed).toBe(true);
    expect(out.text).toBe(expected);
  });
  it.each([
    "నేను ఫోన్ చేయలేను, కానీ మీరు చేయండి.",
    "మీ అమ్మాయికి ఫోన్ చేయమంటారా?",
    "మీరు మీ అబ్బాయికి కాల్ చేయండి.",
    "मैं फ़ोन नहीं कर सकती, आप कर लीजिए।",
    "क्या मैं आपकी बेटी को फ़ोन करूँ?",
    "आप रिमाइंडर लगा लीजिए।",
    "Reminder ledu, meeru alarm pettukondi.",
    "Nenu call cheyalenu.",
  ])("not a claim, kept: %s", (t) => {
    const lang = /[ఀ-౿]/.test(t) ? "te-IN" : /[ऀ-ॿ]/.test(t) ? "hi-IN" : "en-IN";
    expect(removeSaveClaims(t, lang)).toEqual({ text: t, removed: false });
  });
});
