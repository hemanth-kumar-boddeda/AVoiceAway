import { describe, expect, it } from "vitest";
import { mentionsMedicineWord } from "@/server/care/intent";

// How older people in Telangana and Hindi-speaking homes say "I took my tablet", including how speech recognition spells it.
const SAYINGS = [
  "ఈరోజు మాత్ర వేసుకున్నా అమ్మా",
  "మాత్రలు వేసుకున్నాను",
  "బిళ్ళ వేసుకున్నా",
  "బిళ్ల వేసుకున్నాను అండి",
  "మందు వేసుకున్నా",
  "టాబ్లెట్ వేసుకున్నాను",
  "టేబ్లెట్ వేసుకున్నా",
  "ట్యాబ్లెట్ వేసుకున్నా",
  "BP టాబ్లెట్ వేసుకున్నా",
  "ఉదయం షుగర్ మాత్ర వేసేసుకున్నా",
  "matra vesukunna",
  "billa vesukunna",
  "mandu vesukunna amma",
  "tablet vesukunna",
  "आज गोली खा ली",
  "दवाई ले ली जी",
  "टेबलेट ले ली",
  "आज सुबह की गोलियाँ ले लीं",
  "aaj goli kha li",
  "dawai le li",
  "I took my pill this morning",
];

describe("everyday words for a medicine", () => {
  it.each(SAYINGS)("recognises: %s", (said) => expect(mentionsMedicineWord(said)).toBe(true));

  it("does not treat ordinary talk as a medicine", () => {
    for (const said of ["ఈ రోజు నడకకు వెళ్ళాను", "आज मैंने चाय पी", "Good morning, I went for a walk"]) expect(mentionsMedicineWord(said)).toBe(false);
  });
});
