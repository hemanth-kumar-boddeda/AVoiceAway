import { describe, expect, it } from "vitest";
import { extractAddress, extractAge, extractName } from "@/server/voice/onboarding";

describe("profile facts from natural speech", () => {
  it("reads names, ages and address, and never takes a request for a name", () => {
    expect(extractName("my name is lakshmi")).toBe("Lakshmi");
    expect(extractName("నా పేరు లక్ష్మి")).toBe("లక్ష్మి");
    expect(extractName("मेरा नाम सुनीता है")).toBe("सुनीता");
    expect(extractName("I took my tablet this morning and felt tired")).toBeNull();
    expect(extractName("ఆ సుబ్బారావుని పిలి")).toBeNull();
    // Live finding: "do you remember my name?" was saved as the elder's name and shown to the caregiver.
    expect(extractName("గుర్తుందా నీకు")).toBeNull();
    expect(extractName("do you remember my name")).toBeNull();
    expect(extractName("call that Subbarao")).toBeNull();
    expect(extractName("उस सुनीता को बुलाओ")).toBeNull();
    expect(extractName("call me Rao")).toBe("Rao");
    expect(extractName("సుబ్బారావు")).toBe("సుబ్బారావు");
    expect(extractAge("I am 72 years old")).toBe(72);
    expect(extractAge("ten")).toBeNull();
    expect(extractAge("I have 5 grandchildren")).toBeNull();
    expect(extractAddress("call me Amma")).toBe("amma");
    expect(extractAddress("by my name with respect")).toBe("respectful");
  });
});

import { planProfile, volunteered } from "@/server/voice/onboarding";

const actor = { userId: "u", householdId: "h", role: "elder" } as never;
const plan = (transcript: string, proposal: unknown = null, lastAsked = "", stored: unknown = null) => planProfile({ actor, transcript, lastAsked, proposal, stored });

describe("several details volunteered in one sentence", () => {
  it("reads name, age and form of address from one breath in Telugu, English and Hindi", () => {
    expect(volunteered("నా పేరు రాములు, నాకు 72 ఏళ్ళు, నన్ను నాన్నగారు అని పిలవండి")).toEqual({ name: "రాములు", age: 72, address: "nanna" });
    expect(volunteered("my name is Ramulu and I am 72 years old")).toEqual({ name: "Ramulu", age: 72 });
    expect(volunteered("मेरा नाम सुनीता है, मेरी उम्र 68 साल")).toEqual({ name: "सुनीता", age: 68 });
  });
  it("keeps the details even when the model proposed nothing, and writes only what was said", () => {
    expect(plan("నా పేరు రాములు, నాకు 72 ఏళ్ళు")!.fields).toEqual({ preferredName: "రాములు", displayName: "రాములు", ageYears: 72 });
  });
  it("never takes another person's name or age, a bare number or a request", () => {
    expect(volunteered("నా కూతురి పేరు లక్ష్మి, ఆమెకు 40 ఏళ్ళు")).toEqual({});
    expect(volunteered("I have 5 grandchildren")).toEqual({});
    expect(volunteered("call that Subbarao")).toEqual({});
    expect(plan("నాకు 40 ఏళ్ళ కొడుకు ఉన్నాడు")).toBeNull();
  });
  it("answering one question while volunteering another is understood, and a declined field stays declined", () => {
    expect(plan("నా పేరు రాములు", null, "మీ వయసు ఎంత అండి?")!.fields).toMatchObject({ preferredName: "రాములు" });
    const declined = plan("వద్దు చెప్పను", null, "మీ పేరు ఏంటి అండి?")!.fields;
    expect(declined).toEqual({ voiceOnboarding: { declined: ["name"] } });
  });
});
