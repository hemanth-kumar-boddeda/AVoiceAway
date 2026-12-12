import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTtsProfiles } from "@/server/providers/sarvam";

// The shipped default voice profiles: Roopa (bulbul:v3) is the Telugu woman; every other voice is unchanged; the old stable v4 Flash line stays documented for rollback.
const grab = (file: string, re: RegExp) => re.exec(readFileSync(file, "utf8"))?.[1] ?? "";
const compose = grab("docker-compose.yml", /SARVAM_TTS_PROFILES: \$\{SARVAM_TTS_PROFILES:-([^}]+)\}/);
const render = grab("render.yaml", /key: SARVAM_TTS_PROFILES\s*\n\s*value: (\S+)/);
const ROLLBACK = grab(".env.example", /# ROLLBACK \(stable v4 Flash\): SARVAM_TTS_PROFILES=(\S+)/);

describe.each([["docker-compose.yml", compose], ["render.yaml", render]])("%s default SARVAM_TTS_PROFILES", (_n, raw) => {
  const p = parseTtsProfiles(raw);
  it("speaks Telugu in Roopa on bulbul:v3", () => expect(p["te-IN:female"]).toEqual({ model: "bulbul:v3", speaker: "roopa" }));
  it("keeps the men's voices and the Hindi and English women's voices", () => {
    expect(p["te-IN:male"]).toEqual({ model: "bulbul:v3", speaker: "shubh" });
    expect(p["hi-IN:female"]).toEqual({ model: "bulbul:v4-flash", speaker: "ritu_hi_conversation" });
    expect(p["hi-IN:male"]).toEqual({ model: "bulbul:v4-flash", speaker: "aayan_hi_conversational" });
    expect(p["en-IN:female"]).toEqual({ model: "bulbul:v4-flash", speaker: "simran_en_conversation" });
    expect(p["en-IN:male"]).toEqual({ model: "bulbul:v3", speaker: "shubh" });
  });
});

describe("rollback", () => {
  it("is documented and restores the stable v4 Flash Telugu voice without touching the others", () => {
    const old = parseTtsProfiles(ROLLBACK);
    expect(old["te-IN:female"]).toEqual({ model: "bulbul:v4-flash", speaker: "kavitha_te_conversation" });
    const now = parseTtsProfiles(compose);
    for (const k of Object.keys(now).filter((k) => k !== "te-IN:female")) expect(old[k]).toEqual(now[k]);
  });
  it("compose and render ship the same profiles", () => expect(parseTtsProfiles(render)).toEqual(parseTtsProfiles(compose)));
});
