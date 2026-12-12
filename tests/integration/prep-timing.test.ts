import { describe, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
// Measurement only (no provider is called): the server time before the first model call, with an instant scripted model, on the local database.
const pct = (xs: number[], q: number) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];
describe("prepMs", () => {
  it("is measured over 40 ordinary turns", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
    const a = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    const p: VoiceProviders = {
      stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
      chat: { reply: async () => JSON.stringify({ mode: "continue", emotion: "warm", text: "Lovely, tell me more." }) },
      tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
    };
    const prep: number[] = [];
    for (let i = 0; i < 40; i++) {
      const out = await runVoiceTurn({ actor: a, providers: p, input: { text: `The weather is nice today number ${i}` }, idempotencyKey: `prep-${i}-0000`, now: new Date() });
      if (out.status === "ok" && out.latencyMs.prepMs !== undefined) prep.push(out.latencyMs.prepMs);
    }
    process.stderr.write(`PREP_MS n=${prep.length} median=${pct(prep, 0.5)} p90=${pct(prep, 0.9)} max=${Math.max(...prep)}\n`);
  });
});
