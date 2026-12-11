import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/care/version/route";
import { laneCookie, SESSION_COOKIE } from "@/server/auth/cookies";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { CARE_SHARING_CONSENT, setConsent } from "@/server/consent";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { getDb, schema } from "@/server/db";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Finale hardening, item 4: the care-feed counter moves whenever the elder records anything. Without active consent a caregiver
// must not see it move, or withdrawal would still reveal when the elder was active.
async function setup() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "fresh" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  const elderToken = (await redeemInvite({ code, deviceLabel: "phone" })).token;
  const elder = (await resolveSession(elderToken))!;
  return { cg, cgToken: demo.token, elder, elderToken };
}
const version = async (token: string, lane: "caregiver" | "elder") => {
  const res = await GET(new NextRequest(`http://x.test/api/care/version`, { headers: { cookie: `${laneCookie(lane)}=${token}; ${SESSION_COOKIE}=${token}`, referer: `http://x.test/${lane}` } }), {});
  expect(res.status).toBe(200);
  return ((await res.json()) as { version: number | null }).version;
};
const elderActs = (s: Awaited<ReturnType<typeof setup>>, type = "test.activity") => getDb().insert(schema.careEvents).values({ householdId: s.elder.householdId, actorUserId: s.elder.userId, type, payload: {} });

describe("care feed version after consent changes", () => {
  it("a caregiver sees the counter only while consent is active; after withdrawal it stays null while the elder keeps acting", async () => {
    const s = await setup();
    expect(await version(s.cgToken, "caregiver")).toBeNull(); // never consented
    await setConsent(s.elder, true);
    const shared = await version(s.cgToken, "caregiver");
    expect(typeof shared).toBe("number");
    await setConsent(s.elder, false);
    expect(await version(s.cgToken, "caregiver")).toBeNull();
    await elderActs(s);
    await elderActs(s);
    expect(await version(s.cgToken, "caregiver")).toBeNull();
    // The elder always sees her own counter.
    expect(await version(s.elderToken, "elder")).toBeGreaterThan(shared!);
    // Consent given again: the caregiver sees it once more.
    await setConsent(s.elder, true);
    expect(await version(s.cgToken, "caregiver")).toBeGreaterThan(shared!);
  });

  it("is still refused without a session", async () => {
    const res = await GET(new NextRequest("http://x.test/api/care/version"), {});
    expect(res.status).toBe(401);
  });
});

describe("consent wording", () => {
  it("does not claim audio and transcripts are handled the same way", () => {
    const t = CARE_SHARING_CONSENT.text;
    expect(t).not.toMatch(/does not record or store your voice/i);
    expect(t).toMatch(/does not keep the recording/i);
    expect(t).toMatch(/text of what you say.*saved/i);
    expect(t).toMatch(/outside AI service/i);
    expect(t).toMatch(/outside\s+speech service/i);
    expect(CARE_SHARING_CONSENT.textVersion).toBe("2026-12-05.v3");
  });
});
