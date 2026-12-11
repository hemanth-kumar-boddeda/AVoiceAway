import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/server/voice/prompt";

describe("buildSystemPrompt: the elder's choice of voice and manner", () => {
  const base = { elderName: "Lakshmi", language: "hi-IN" as const };

  it("a man's voice uses masculine Hindi for himself and never the feminine forms", () => {
    const p = buildSystemPrompt({ ...base, persona: { voice: "male", style: "friend" } });
    expect(p).toMatch(/speak as a man/i);
    expect(p).toContain("सकता");
    expect(p).not.toContain("सकती");
  });

  it("never assumes the gender of the person, whichever voice is chosen", () => {
    for (const voice of ["female", "male"] as const) expect(buildSystemPrompt({ ...base, persona: { voice, style: "friend" } })).toMatch(/never assume the gender/i);
  });

  it("the family manner is warm and respectful but never claims to be, or to have, a relative", () => {
    const p = buildSystemPrompt({ ...base, persona: { voice: "female", style: "family" } });
    expect(p).toMatch(/younger member of the family/i);
    expect(p).toMatch(/not a relative/i);
    expect(p).toMatch(/never imitate or claim to be a real person/i);
  });

  it("keeps every safety rule in every combination", () => {
    for (const voice of ["female", "male"] as const)
      for (const style of ["friend", "family"] as const) {
        const p = buildSystemPrompt({ ...base, persona: { voice, style } });
        expect(p).toMatch(/AI, not a human/);
        expect(p).toMatch(/Diagnose/);
        expect(p).toMatch(/do not say you saved/i);
      }
  });

  it("teaches a natural spoken register with examples", () => {
    expect(buildSystemPrompt(base)).toMatch(/SOUNDING NATURAL/);
  });
});

describe("buildSystemPrompt: forms of address", () => {
  const base = { elderName: "Lakshmi", language: "te-IN" as const };
  it("calls the elder అమ్మా or నాన్నగారు only when they chose it", () => {
    expect(buildSystemPrompt(base)).toMatch(/Do not call them అమ్మా or నాన్నా unless they ask/);
    expect(buildSystemPrompt({ ...base, persona: { address: "amma" } })).toMatch(/asked to be called అమ్మా/);
    expect(buildSystemPrompt({ ...base, persona: { address: "nanna" } })).toMatch(/asked to be called నాన్నగారు/);
  });
  it("always uses आप and जी in Hindi, and never invents family actions", () => {
    for (const address of ["respectful", "amma", "nanna"] as const) {
      const p = buildSystemPrompt({ ...base, persona: { address } });
      expect(p).toMatch(/always use आप and जी/);
      expect(p).toMatch(/never invent what a family member did/i);
      expect(p).toMatch(/not a relative/i);
    }
  });
  it("carries rhythm references only, without the stock reactions the human acceptance session rejected", () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain("ఆయన గుర్తొచ్చారా? ఆయన గురించి చెప్పాలనిపిస్తే చెప్పండి. నేను వింటాను.");
    expect(p).toMatch(/never copy these descriptions or examples word for word/);
    expect(p).not.toContain("అయ్యో అమ్మా! ఒంటరిగా అనిపిస్తోందా అండి?");
  });
});
