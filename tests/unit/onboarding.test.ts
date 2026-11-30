import { describe, expect, it } from "vitest";
import type { SessionUser } from "@/server/auth/sessions";
import { extractAddress, extractAge, extractMedicineName, extractName, extractPerson, extractShortText, extractSlots, promptFor, stepOnboarding, type ObState } from "@/server/voice/onboarding";

const actor = { userId: "u1", householdId: "h1", role: "elder", displayName: "Demo" } as unknown as SessionUser;
const step = (state: ObState, transcript: string, language: "te-IN" | "hi-IN" | "en-IN" = "en-IN") => stepOnboarding({ actor, language, transcript, state });

// Behaviour under test: spoken setup asks one thing at a time, never guesses, keeps medicines as drafts, and shares only on a spoken yes.
describe("spoken onboarding", () => {
  it("reads names, ages, address and slots from natural speech", () => {
    expect(extractName("my name is lakshmi")).toBe("Lakshmi");
    expect(extractName("నా పేరు లక్ష్మి")).toBe("లక్ష్మి");
    expect(extractName("मेरा नाम सुनीता है")).toBe("सुनीता");
    expect(extractName("I took my tablet this morning and felt tired")).toBeNull();
    // A request about someone is not a name.
    expect(extractName("ఆ సుబ్బారావుని పిలి")).toBeNull();
    expect(extractName("call that Subbarao")).toBeNull();
    expect(extractName("उस सुनीता को बुलाओ")).toBeNull();
    expect(extractName("call me Rao")).toBe("Rao");
    expect(extractName("సుబ్బారావు")).toBe("సుబ్బారావు");
    expect(extractAge("I am 72 years old")).toBe(72);
    expect(extractAge("ten")).toBeNull();
    expect(extractAge("I have 5 grandchildren")).toBeNull();
    expect(extractAddress("call me Amma")).toBe("amma");
    expect(extractAddress("by my name with respect")).toBe("respectful");
    expect(extractSlots("morning and night")).toEqual(["morning", "night"]);
    expect(extractMedicineName("I take Telma")).toBe("Telma");
    expect(extractMedicineName("Telma 40 tablet")).toBeNull(); // a dose is never taken from speech
  });

  it("picks the language, changes the conversation language, and keeps asking if it is unclear", () => {
    const r = step({ step: "language" }, "Telugu please");
    expect(r.language).toBe("te-IN");
    expect(r.next).toMatchObject({ step: "name" });
    expect(r.apply).toBeDefined();
    const unclear = step({ step: "language" }, "Telugu and Hindi both");
    expect(unclear.next).toEqual({ step: "language" });
    expect(unclear.apply).toBeUndefined();
  });

  it("confirms a name before keeping it, and a no asks again", () => {
    const heard = step({ step: "name" }, "my name is Ravi");
    expect(heard.next).toEqual({ step: "name_confirm", draft: { name: "Ravi" } });
    expect(heard.apply).toBeUndefined();
    const no = step(heard.next!, "no");
    expect(no.next).toMatchObject({ step: "name" });
    const yes = step(heard.next!, "yes");
    expect(yes.next).toMatchObject({ step: "age" });
    expect(yes.apply).toBeDefined();
  });

  it("never loops on the name: a polite yes, a yes with the name, or the same name again all keep it; a no or a new name are handled once", () => {
    const pending: ObState = { step: "name_confirm", draft: { name: "రత్నం", fast: true } };
    for (const said of ["అవును అండి.", "అవును, రత్నం.", "అవును రత్నం గారు.", "రత్నం.", "నా పేరు రత్నం.", "రత్నం అండి.", "అవ్ను.", "Avunu andi", "हाँ जी।"]) {
      const r = step(pending, said, "te-IN");
      expect(r.next, said).toMatchObject({ step: "age", draft: { fast: true } });
      expect(r.apply, said).toBeDefined();
    }
    // A no asks for the name again; it never keeps the pending one.
    for (const said of ["కాదు.", "కాదండి.", "No."]) {
      const r = step(pending, said, "te-IN");
      expect(r.next, said).toMatchObject({ step: "name" });
      expect(r.apply, said).toBeUndefined();
    }
    // A different name is a correction: confirmed once, and confirming that one moves on.
    const corrected = step(pending, "కాదు, నా పేరు లక్ష్మి.", "te-IN");
    expect(corrected.next).toMatchObject({ step: "name_confirm", draft: { name: "లక్ష్మి" } });
    expect(step(corrected.next!, "అవును.", "te-IN").next).toMatchObject({ step: "age" });
    // The same yes delivered twice (a retried request) does not re-ask for the name: the second one lands on the age question.
    const first = step(pending, "అవును.", "te-IN");
    expect(step(first.next!, "అవును.", "te-IN").next).toMatchObject({ step: "age" });
  });

  it("lets age be skipped and never stores it unless a number was said", () => {
    const skipped = step({ step: "age" }, "skip");
    expect(skipped.next).toMatchObject({ step: "address" });
    expect(skipped.apply).toBeUndefined();
    expect(step({ step: "age" }, "none of your business").next).toEqual({ step: "age" });
  });

  it("turns a spoken medicine into a draft with no dose and promises no reminder", () => {
    const med = step({ step: "meds" }, "I take Telma");
    expect(med.next).toEqual({ step: "meds_slot", draft: { med: "Telma" } });
    expect(med.apply).toBeUndefined(); // nothing written until the time of day is heard
    const slot = step(med.next!, "morning");
    expect(slot.next).toMatchObject({ step: "meds_more" });
    expect(slot.apply).toBeDefined();
    expect(slot.text).toMatch(/draft/i);
    expect(slot.text).toMatch(/won't remind/i);
    expect(slot.text).not.toMatch(/verified|activated|saved to your list/i);
    expect(step({ step: "meds" }, "none").next).toMatchObject({ step: "people" });
  });

  it("asks the voice choice, and people only keep going on a yes", () => {
    expect(step({ step: "voice" }, "a man's voice please").apply).toBeDefined();
    expect(step({ step: "voice" }, "hmm").next).toMatchObject({ step: "voice" });
    expect(step({ step: "people" }, "skip").next).toMatchObject({ step: "family" });
    expect(extractPerson("my daughter Priya")).toEqual({ relation: "daughter", person: "Priya" });
    expect(extractShortText("I like old film songs", 6)).toBeTruthy();
  });

  it("never puts a predefined name in a fresh prompt", () => {
    for (const l of ["te-IN", "hi-IN", "en-IN"] as const)
      for (const s of ["language", "name", "age", "address", "voice", "meds", "people", "interest", "routine", "family", "sharing"] as const)
        expect(promptFor(s, l)).not.toMatch(/Lakshmi|లక్ష్మి|लक्ष्मी|Ravi|Priya/);
  });

  it("shares with family only on a spoken yes, and finishes either way", () => {
    expect(step({ step: "sharing" }, "maybe tomorrow").next).toEqual({ step: "sharing" });
    const yes = step({ step: "sharing" }, "yes please");
    const no = step({ step: "sharing" }, "no");
    expect(yes.next).toBeNull();
    expect(no.next).toBeNull();
    expect(yes.text).toMatch(/will be shared/);
    expect(no.text).toMatch(/Nothing is being shared/);
  });

  it("asks every step in all three languages without placeholders", () => {
    for (const l of ["te-IN", "hi-IN", "en-IN"] as const) {
      for (const s of ["language", "name", "age", "address", "voice", "meds", "meds_more", "people", "interest", "routine", "family", "sharing"] as const) {
        expect(promptFor(s, l)).not.toMatch(/undefined/);
      }
      expect(promptFor("meds_slot", l, { med: "Telma" })).toContain("Telma");
    }
  });
  it("demonstration setup goes from age straight to the sharing question", () => {
    const r = step({ step: "age", draft: { fast: true } }, "72");
    expect(r.next?.step).toBe("sharing");
    expect(step({ step: "age" }, "72").next?.step).toBe("address");
  });
});
