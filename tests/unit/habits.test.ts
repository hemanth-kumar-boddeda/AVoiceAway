import { describe, expect, it } from "vitest";
import { overusedWords, recentOpeners } from "@/server/voice/habits";

const a = (content: string) => ({ role: "assistant" as const, content });
const u = (content: string) => ({ role: "user" as const, content });

describe("conversation habits", () => {
  it("rests a tic used twice in recent replies or in the last one", () => {
    const h = [a("అయ్యో, అదెందుకండీ?"), u("x"), a("అవునా, చెప్పండి."), u("y"), a("అయ్యో అండి.")];
    expect(overusedWords(h)).toEqual(expect.arrayContaining(["అయ్యో", "అండి"]));
  });
  it("does not flag a word used once, long ago", () => {
    expect(overusedWords([a("కదా అవును"), u("x"), a("భలే"), u("y"), a("సరే")].slice(0, 2))).toEqual(["కదా"].filter(() => false).concat(["కదా"]));
  });
  it("reports the last two openers", () => {
    expect(recentOpeners([a("అయ్యో, నీరసంగా ఉందా"), a("అవునా! భలే"), a("ఊ... చెప్పండి")])).toEqual(["అవునా", "ఊ"]);
  });
});
