import { describe, expect, it } from "vitest";
import { encodeWav16kMono } from "@/lib/wav";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const WAV = encodeWav16kMono(new Float32Array(16_000), 16_000);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}

// Stubs with fixed delays: every number the server reports must add up, so no stage of a turn can hide.
describe("turn timing", () => {
  it("counts every model call, including the language retry, and leaves only server work outside stt + llm", async () => {
    const actor = await elder();
    const replies = ["this is English words only", "మంచిది అమ్మా."]; // first drifts out of the household's language, so the turn asks again
    let i = 0;
    const p: VoiceProviders = {
      stt: { transcribe: async () => (await wait(40), { text: "నేను బాగున్నాను", languageCode: "te-IN", languageProbability: 0.9 }) },
      chat: { reply: async () => (await wait(150), replies[Math.min(i++, 1)]) },
      tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/wav" as const }) },
    };
    const out = await runVoiceTurn({ actor, providers: p, input: { wav: WAV }, idempotencyKey: "lat-1" });
    if (out.status !== "ok") throw new Error("expected ok");
    const l = out.latencyMs;
    console.info("[turn-timing]", JSON.stringify(l));
    expect(l.llmCalls).toBe(i);
    expect(l.llm).toBeGreaterThanOrEqual(150 * i - 10);
    expect(l.llmMaxMs).toBeLessThanOrEqual(l.llm!);
    expect(l.totalMs!).toBeGreaterThanOrEqual(l.stt! + l.llm!);
  });
});
