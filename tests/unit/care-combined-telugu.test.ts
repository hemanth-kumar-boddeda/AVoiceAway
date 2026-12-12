import { describe, expect, it } from "vitest";
import { looksLikeWellnessNote } from "@/server/care/wellness";
import { mentionsMedicineWord, NOT_A_REPORT, QUESTION } from "@/server/care/intent";

// The exact human-acceptance sentence class: a medicine report and a feeling in one Telugu sentence, in unseen wordings.
describe.each([
  "ఈరోజు బీపీ టాబ్లెట్ వేసుకున్నాను, కానీ కొంచెం అలసటగా ఉంది.",
  "ఈ ఉదయం బీపీ మాత్ర వేసుకున్నాను, కొంచెం నీరసంగా ఉంది",
  "బీపీ టాబ్లెట్ వేసుకున్నాను కానీ తల తిరుగుతున్నట్టు ఉంది",
  "आज बीपी की गोली ली, लेकिन थोड़ी थकान है",
])("%s", (s) => {
  it("is read as a statement carrying both a medicine and a feeling", () => {
    expect(mentionsMedicineWord(s)).toBe(true);
    expect(looksLikeWellnessNote(s)).toBe(true);
    expect(QUESTION.test(s)).toBe(false);
    expect(NOT_A_REPORT.test(s)).toBe(false);
  });
});
