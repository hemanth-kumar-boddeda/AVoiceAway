import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { route } from "@/server/http";
import { issuePresenterCookie, PRESENTER_COOKIE } from "@/server/presenter";
import { budgetFromEnv, chargeStt, chargeTts, currentSpeechTier, withSpeechTier, type SpeechBudget } from "@/server/voice/budget";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Finale hardening, item 1: speech held back for the presenter. Public visitors can never spend the reserve; nobody can pass
// the overall provider cap; every charge stays all-or-nothing. No provider is called in these tests.
const B: SpeechBudget = { sttSecondsPerDay: 100, sttSecondsTotal: 150, ttsCharsPerDay: 1000, ttsCharsTotal: 1500, presenterSttSecondsReserve: 30, presenterTtsCharsReserve: 400 };
const refused = (p: Promise<unknown>) => p.then(() => null, (e) => e);
const used = async (key: string) => ((await getDb().execute<{ count: number }>(sql`select count from rate_limits where key = ${key}`))[0]?.count ?? 0);
const SECRET = "p".repeat(40);
const saved = process.env.PRESENTER_TOKEN;
afterEach(() => (saved === undefined ? delete process.env.PRESENTER_TOKEN : (process.env.PRESENTER_TOKEN = saved)));

describe("presenter speech reservation", () => {
  it("reads the reserve from the environment; unset means no reservation", () => {
    expect(budgetFromEnv({})).toMatchObject({ presenterSttSecondsReserve: 0, presenterTtsCharsReserve: 0 });
    expect(budgetFromEnv({ PRESENTER_STT_SECONDS_RESERVE: "120", PRESENTER_TTS_CHARS_RESERVE: "x" })).toMatchObject({ presenterSttSecondsReserve: 120, presenterTtsCharsReserve: 0 });
  });

  it("public speech stops at the overall limit minus the reserve; the presenter can still speak afterwards", async () => {
    await chargeStt(70, B, "public");
    expect(await refused(chargeStt(1, B, "public"))).toMatchObject({ status: 429, code: "speech_budget" });
    await chargeStt(30, B, "presenter");
    expect(await used("speech:stt:day")).toBe(100);
    expect(await used("speech:stt:public:day")).toBe(70);
  });

  it("nobody passes the overall cap, presenter included", async () => {
    await chargeTts(600, B, "public");
    await chargeTts(400, B, "presenter");
    expect(await refused(chargeTts(1, B, "presenter"))).toMatchObject({ code: "speech_budget" });
    expect(await refused(chargeTts(1, B, "public"))).toMatchObject({ code: "speech_budget" });
    expect(await used("speech:tts:day")).toBe(1000);
  });

  it("the 30-day total is reserved the same way", async () => {
    const wideDay = { ...B, sttSecondsPerDay: 10_000 };
    await chargeStt(120, wideDay, "public");
    expect(await refused(chargeStt(1, wideDay, "public"))).toMatchObject({ code: "speech_budget" });
    await chargeStt(30, wideDay, "presenter");
    expect(await refused(chargeStt(1, wideDay, "presenter"))).toMatchObject({ code: "speech_budget" });
  });

  it("a refused public charge spends nothing anywhere (all or nothing across all four counters)", async () => {
    await chargeStt(60, B, "public");
    expect(await refused(chargeStt(20, B, "public"))).toMatchObject({ code: "speech_budget" });
    expect(await used("speech:stt:day")).toBe(60);
    expect(await used("speech:stt:public:day")).toBe(60);
    expect(await used("speech:stt:public:total")).toBe(60);
    expect(await used("speech:stt:total")).toBe(60);
  });

  it("presenter use can take what the public left, but public use can never take the reserve", async () => {
    await chargeStt(90, B, "presenter");
    expect(await refused(chargeStt(11, B, "public"))).toMatchObject({ code: "speech_budget" });
    await chargeStt(10, B, "public");
    expect(await used("speech:stt:day")).toBe(100);
  });

  it("concurrent public requests cannot overspend the public allocation, nor touch the reserve", async () => {
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => chargeStt(5, B, "public")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(14); // 70 / 5
    expect(await used("speech:stt:public:day")).toBe(70);
    await chargeStt(30, B, "presenter");
    expect(await used("speech:stt:day")).toBe(100);
  });

  it("with no reserve, public and overall limits are the same (unchanged behaviour)", async () => {
    const none = { ...B, presenterSttSecondsReserve: 0 };
    await chargeStt(100, none, "public");
    expect(await refused(chargeStt(1, none, "presenter"))).toMatchObject({ code: "speech_budget" });
  });

  it("the tier defaults to public, and route() sets presenter ONLY for a valid presenter cookie", async () => {
    expect(currentSpeechTier()).toBe("public");
    expect(withSpeechTier("presenter", () => currentSpeechTier())).toBe("presenter");
    process.env.PRESENTER_TOKEN = SECRET;
    const seen = route(async () => Response.json({ tier: currentSpeechTier() }));
    const ask = async (cookie?: string) => ((await (await seen(new NextRequest("http://x.test/api/voice/tts", { headers: cookie ? { cookie } : {} }), {})).json()) as { tier: string }).tier;
    expect(await ask()).toBe("public");
    expect(await ask(`${PRESENTER_COOKIE}=1`)).toBe("public");
    expect(await ask(`${PRESENTER_COOKIE}=true`)).toBe("public");
    expect(await ask(`${PRESENTER_COOKIE}=${issuePresenterCookie(Date.now(), { PRESENTER_TOKEN: "x".repeat(40) })}`)).toBe("public");
    expect(await ask(`${PRESENTER_COOKIE}=${issuePresenterCookie()}`)).toBe("presenter");
    // Turning presenter access off demotes the same cookie to public.
    const cookie = issuePresenterCookie()!;
    delete process.env.PRESENTER_TOKEN;
    expect(await ask(`${PRESENTER_COOKIE}=${cookie}`)).toBe("public");
  });
});
