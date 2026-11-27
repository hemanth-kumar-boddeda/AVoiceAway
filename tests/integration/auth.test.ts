import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { listDevices, resolveSession, revokeSession } from "@/server/auth/sessions";
import { consumeRateLimit } from "@/server/rate-limit";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function caregiverOf(demo: { token: string }) {
  const user = await resolveSession(demo.token);
  if (!user) throw new Error("demo session did not resolve");
  return user;
}

describe("synthetic demo household", () => {
  it("creates an isolated, clearly labelled synthetic household with a caregiver session", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const me = await caregiverOf(demo);
    expect(me.role).toBe("caregiver");
    expect(me.householdId).toBe(demo.householdId);
    const household = await getDb().query.households.findFirst({ where: (h, { eq }) => eq(h.id, demo.householdId) });
    expect(household?.isSyntheticDemo).toBe(true);
    expect(household?.name).toMatch(/synthetic/i);
    expect(household?.expiresAt).not.toBeNull();
  });

  it("rejects sessions of an expired demo household", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    await getDb()
      .update(schema.households)
      .set({ expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.households.id, demo.householdId));
    expect(await resolveSession(demo.token)).toBeNull();
  });
});

describe("invitations", () => {
  it("pairs an elder device exactly once", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const { code } = await createInvite(await caregiverOf(demo), "elder");
    const paired = await redeemInvite({ code, deviceLabel: "elder phone" });
    const elder = await resolveSession(paired.token);
    expect(elder).toMatchObject({ role: "elder", userId: demo.elderId, householdId: demo.householdId });
    await expect(redeemInvite({ code, deviceLabel: "again" })).rejects.toMatchObject({ code: "invite_invalid" });
  });

  it("lets exactly one of two concurrent redemptions win", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const { code } = await createInvite(await caregiverOf(demo), "elder");
    const results = await Promise.allSettled([
      redeemInvite({ code, deviceLabel: "one" }),
      redeemInvite({ code, deviceLabel: "two" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const sessions = await getDb().select().from(schema.deviceSessions).where(eq(schema.deviceSessions.householdId, demo.householdId));
    expect(sessions).toHaveLength(2); // creator's caregiver session + one elder session
  });

  it("rejects an expired invitation", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const { code } = await createInvite(await caregiverOf(demo), "elder");
    await getDb()
      .update(schema.invites)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(schema.invites.householdId, demo.householdId));
    await expect(redeemInvite({ code, deviceLabel: "late" })).rejects.toMatchObject({ code: "invite_invalid" });
  });

  it("rejects unknown and malformed codes with the same error", async () => {
    await expect(redeemInvite({ code: "ABCD-EFGH", deviceLabel: "x" })).rejects.toMatchObject({ code: "invite_invalid" });
    await expect(redeemInvite({ code: "nope", deviceLabel: "x" })).rejects.toMatchObject({ code: "invite_invalid" });
  });

  it("creates a new caregiver user for a caregiver invitation and requires a name", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const { code } = await createInvite(await caregiverOf(demo), "caregiver");
    await expect(redeemInvite({ code, deviceLabel: "x" })).rejects.toMatchObject({ code: "display_name_required" });
    const second = await redeemInvite({ code, deviceLabel: "sister laptop", displayName: "Priya" });
    const user = await resolveSession(second.token);
    expect(user).toMatchObject({ role: "caregiver", householdId: demo.householdId, displayName: "Priya" });
    expect(user?.userId).not.toBe((await caregiverOf(demo)).userId);
  });

  it("does not let an elder create invitations", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const { code } = await createInvite(await caregiverOf(demo), "elder");
    const elder = await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token);
    await expect(createInvite(elder!, "caregiver")).rejects.toMatchObject({ status: 403 });
  });
});

describe("device sessions", () => {
  it("a revoked session no longer resolves", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const caregiver = await caregiverOf(demo);
    const { code } = await createInvite(caregiver, "elder");
    const paired = await redeemInvite({ code, deviceLabel: "phone" });
    const elder = await resolveSession(paired.token);
    await revokeSession(caregiver, elder!.sessionId);
    expect(await resolveSession(paired.token)).toBeNull();
  });

  it("a caregiver cannot list or revoke devices of another household", async () => {
    const a = await createSyntheticDemoHousehold({ deviceLabel: "a" });
    const b = await createSyntheticDemoHousehold({ deviceLabel: "b" });
    const caregiverA = await caregiverOf(a);
    const caregiverB = await caregiverOf(b);
    const devicesA = await listDevices(caregiverA);
    expect(devicesA.every((d) => d.householdId === a.householdId)).toBe(true);
    await expect(revokeSession(caregiverA, caregiverB.sessionId)).rejects.toMatchObject({ status: 404 });
    expect(await resolveSession(b.token)).not.toBeNull();
  });

  it("an elder may revoke only their own session", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const caregiver = await caregiverOf(demo);
    const { code } = await createInvite(caregiver, "elder");
    const elder = await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token);
    await expect(revokeSession(elder!, caregiver.sessionId)).rejects.toMatchObject({ status: 403 });
    await revokeSession(elder!, elder!.sessionId);
  });
});

describe("rate limits", () => {
  it("blocks after the limit within a window", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit("pair:1.2.3.4", 3, 600));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[3].retryAfterSeconds).toBeGreaterThan(0);
    expect((await consumeRateLimit("pair:5.6.7.8", 3, 600)).allowed).toBe(true);
  });
});
