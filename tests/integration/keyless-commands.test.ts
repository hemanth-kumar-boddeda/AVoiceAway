import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/voice/turn/route";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Deterministic commands are answered by code. They must not need a conversation-model key; free conversation still does.
const post = (cookie: string, body: object, key: string) =>
  POST(new NextRequest("http://localhost:3000/api/voice/turn", { method: "POST", headers: { cookie, "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body) }), {});
const noKeys = () => ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "LLM_PROVIDER"].forEach((k) => vi.stubEnv(k, ""));
async function phone() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
  return `avoiceaway_session_elder=${(await redeemInvite({ code, deviceLabel: "phone" })).token}`;
}

describe("POST /api/voice/turn with no conversation-model key", () => {
  it("answers typed app commands and a goodbye from code", async () => {
    noKeys();
    const cookie = await phone();
    const my = await post(cookie, { text: "open my day" }, "keyless-0001");
    expect(my.status).toBe(200);
    expect((await my.json()).ui).toMatchObject({ kind: expect.any(String) });
    const dark = await post(cookie, { text: "dark mode" }, "keyless-0002");
    expect(dark.status).toBe(200);
    const bye = await post(cookie, { text: "goodbye" }, "keyless-0003");
    expect(bye.status).toBe(200);
    expect((await bye.json()).control).toBe("end");
  });

  it("still refuses free conversation without a key, and stores nothing for it", async () => {
    noKeys();
    const cookie = await phone();
    const before = (await getDb().select().from(schema.conversationTurns)).length;
    const res = await post(cookie, { text: "tell me a story about a river" }, "keyless-0004");
    expect(res.status).toBe(503);
    expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(before);
  });

  it("still needs an elder session", async () => {
    noKeys();
    expect((await post("", { text: "open my day" }, "keyless-0005")).status).toBe(401);
  });
});
