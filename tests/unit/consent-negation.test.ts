import { describe, expect, it } from "vitest";
import { detectConfirmation } from "@/server/care/confirmation";
import { answerTo } from "@/server/care/spoken-consent";

// A refusal that also contains an agreeable word must never be read as agreement.
const REFUSALS = ["don't share it, ok", "not ok", "that is not right", "do not share, okay", "please don't, okay", "ok don't share it", "सही नहीं है, ठीक", "ఆ వద్దు చెప్పు", "అవును కాదు చెప్పండి", "haan mat batao"];

describe("negation never becomes consent", () => {
  it.each(REFUSALS)("%s", (t) => {
    expect(detectConfirmation(t)).not.toBe("yes");
    expect(answerTo("share", t)).not.toBe("yes");
    expect(answerTo("memory", t)).not.toBe("yes");
  });
  it("still reads plain agreement and refusal", () => {
    for (const t of ["yes", "ok", "అవును", "ఆ, వాళ్ళకి చెప్పు"]) expect(answerTo("share", t), t).toBe("yes");
    for (const t of ["మర్చిపోవద్దు", "ఆ గుర్తుపెట్టుకో"]) expect(answerTo("memory", t), t).toBe("yes");
    for (const t of ["no", "వద్దు", "don't"]) expect(detectConfirmation(t) === "yes", t).toBe(false);
  });
});
