import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { getSetup, setSetup } from "@/server/voice/persona";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "p" })).token))!;
}

describe("first-run setup", () => {
  it("starts not onboarded, saves the language, and records finished or skipped once", async () => {
    const e = await elder();
    expect((await getSetup(e.userId)).onboarded).toBe(false);
    await setSetup(e.userId, { language: "hi-IN" });
    expect(await getSetup(e.userId)).toEqual({ language: "hi-IN", onboarded: false, name: null });
    await setSetup(e.userId, { onboarded: true });
    expect(await getSetup(e.userId)).toEqual({ language: "hi-IN", onboarded: true, name: null });
    // Saving the language later does not undo "finished".
    await setSetup(e.userId, { language: "en-IN" });
    expect(await getSetup(e.userId)).toEqual({ language: "en-IN", onboarded: true, name: null });
  });

  it("keeps each elder's setup separate", async () => {
    const a = await elder();
    const b = await elder();
    await setSetup(a.userId, { language: "hi-IN", onboarded: true });
    expect(await getSetup(b.userId)).toMatchObject({ onboarded: false });
  });
});
