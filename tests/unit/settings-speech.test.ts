import { describe, expect, it } from "vitest";
import { planSettings, settingsAsk } from "@/server/care/settings-speech";

// Behaviour under test: spoken language, voice and speed changes are recognised in short requests only, never in ordinary sentences.
describe("spoken settings", () => {
  it.each([
    ["please speak in Hindi", { language: "hi-IN" }],
    ["speak in English", { language: "en-IN" }],
    // Live Telugu speech recognition writes English requests in Telugu script; these were ignored and the model falsely agreed.
    ["టాక్ ఇన్ ఇంగ్లీష్.", { language: "en-IN" }],
    ["ఆస్క్డ్ యు టు టాక్ ఇన్ ఇంగ్లీష్.", { language: "en-IN" }],
    ["స్పీక్ ఇన్ ఇంగ్లీష్", { language: "en-IN" }],
    ["ఇంగ్లీష్ ప్లీజ్", { language: "en-IN" }],
    // A complaint about slowness resets the pace; it must never lock the voice slower.
    ["వై ఆర్ యు టాకింగ్ స్లోలీ?", { pace: "normal" }],
    ["why are you speaking so slowly", { pace: "normal" }],
    ["ఓకే, ఫాస్ట్ ఫాస్ట్ గా మాట్లాడు.", { pace: "fast" }],
    ["తెలుగులో మాట్లాడండి", { language: "te-IN" }],
    ["हिंदी में बोलिए", { language: "hi-IN" }],
    ["telugu lo matladandi", { language: "te-IN" }],
    ["use a man's voice", { voice: "male" }],
    ["I want a woman's voice", { voice: "female" }],
    ["మగ గొంతు కావాలి", { voice: "male" }],
    ["आदमी की आवाज़ में बोलिए", { voice: "male" }],
    ["speak slower please", { pace: "slow" }],
    ["please speak slowly", { pace: "slow" }],
    ["धीरे बोलिए", { pace: "slow" }],
    ["నెమ్మదిగా మాట్లాడండి", { pace: "slow" }],
    ["speak faster", { pace: "fast" }],
    ["jaldi bolo", { pace: "fast" }],
    ["normal speed please speak", { pace: "normal" }],
  ])("%s", (t, expected) => {
    expect(settingsAsk(t)).toEqual(expected);
  });

  it.each([
    "I speak Telugu and my daughter speaks English",
    "I took my BP tablet slowly with some water this morning and felt tired",
    "my son's voice sounded tired on the phone yesterday evening",
    "what is the weather like today",
    "good morning",
    "",
  ])("leaves alone: %s", (t) => {
    expect(settingsAsk(t)).toBeNull();
  });

  it("confirms in the language that applies after the change, and never claims more than it changed", () => {
    const plan = planSettings({ language: "te-IN", pace: "slow" }, "elder-1", "en-IN");
    expect(plan.reply?.text).toMatch(/^సరే/);
    expect(plan.reply?.text).not.toMatch(/saved|recorded|informed/i);
    expect(plan.outcome).toEqual({ kind: "changed", detail: { what: "settings", language: "te-IN", pace: "slow" } });
    expect(planSettings({ voice: "male" }, "elder-1", "hi-IN").reply?.text).toMatch(/पुरुष/);
  });
});
