import { describe, expect, it } from "vitest";
import { resolveSession } from "@/server/auth/sessions";
import { getDb } from "@/server/db";
import { appendCareEvent } from "@/server/events";
import { experienceFeed, startExperience } from "@/server/experience";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Behaviour under test: /experience starts a fresh synthetic household with two separate sessions; the Care Intelligence feed is
// readable only with the elder session and never includes another household's events.
describe("experience start and feed", () => {
  it("creates separate elder and caregiver sessions in one empty household", async () => {
    const { caregiverToken, elderToken } = await startExperience("test");
    const cg = (await resolveSession(caregiverToken))!;
    const el = (await resolveSession(elderToken))!;
    expect(cg.role).toBe("caregiver");
    expect(el.role).toBe("elder");
    expect(cg.householdId).toBe(el.householdId);
    const feed = await experienceFeed(el, 0);
    expect(feed.profile.name).toBeNull();
    expect(feed.memories).toHaveLength(0);
    expect(feed.sharing).toBe(false);
    expect(JSON.stringify(feed)).not.toMatch(/Lakshmi|Priya|Ravi/);
  });

  it("refuses the caregiver session", async () => {
    const { caregiverToken } = await startExperience("test");
    const cg = (await resolveSession(caregiverToken))!;
    await expect(experienceFeed(cg, 0)).rejects.toThrow();
  });

  it("two fresh experiences never see each other's events", async () => {
    const a = await startExperience("a");
    const b = await startExperience("b");
    const ea = (await resolveSession(a.elderToken))!;
    const eb = (await resolveSession(b.elderToken))!;
    await appendCareEvent(getDb(), { householdId: ea.householdId, type: "medication.draft_created" });
    const fa = await experienceFeed(ea, 0);
    const fb = await experienceFeed(eb, 0);
    expect(fa.items.map((i) => i.title)).toContain("Caregiver verification required");
    expect(fb.items.map((i) => i.title)).not.toContain("Caregiver verification required");
    expect((await experienceFeed(ea, fa.lastId)).items).toHaveLength(0);
  });
});
