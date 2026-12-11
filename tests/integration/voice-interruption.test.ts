import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const MORNING = new Date("2026-11-28T02:45:00Z");

async function household() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { caregiver, elder };
}

type Care = Record<string, unknown>;
const model = (text: string, care?: Care, mode = "continue", emotion = "warm") => JSON.stringify({ mode, emotion, text, ...(care ? { care } : {}) });
function stubProviders(replies: string[]) {
  const log = { systems: [] as string[], calls: 0 };
  let i = 0;
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async (input) => { log.calls++; log.systems.push(input.system); return replies[Math.min(i++, replies.length - 1)]; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, log };
}
const say = async (elder: Awaited<ReturnType<typeof household>>["elder"], providers: VoiceProviders, text: string, key: string, now: Date) =>
  runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: key, now });
const reports = () => getDb().select().from(schema.medicationReports);
const active = async () => (await reports()).filter((r) => r.supersededBy === null);
const pendingRows = () => getDb().select().from(schema.pendingCareActions);
const bp = { action: "report_medication", medication: "BP tablet", status: "taken" };

// What the browser sends when a medicine question is interrupted: whatever was heard over it becomes the next turn.
describe("an interrupted medicine confirmation records nothing by itself", () => {
  it.each(["wait", "hmm", "ఆగండి", "रुको", "no no, I did not take it", "yes... no, wait"])("%s", async (heard) => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("సరే.")]);
    await say(elder, providers, "I took my BP tablet", "i1", MORNING);
    await say(elder, providers, heard, "i2", MORNING);
    expect((await active()).filter((r) => r.status === "taken")).toHaveLength(0);
  });

  it("a cough or echo that holds no words keeps the question open and writes nothing", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp)]);
    await say(elder, providers, "I took my BP tablet", "c1", MORNING);
    providers.stt.transcribe = async () => ({ text: "", languageCode: null, languageProbability: null });
    const out = await runVoiceTurn({ actor: elder, providers, input: { wav: new Uint8Array(8) }, idempotencyKey: "c2", now: MORNING });
    expect(out.status).toBe("no_speech");
    expect(await reports()).toHaveLength(0);
    expect((await pendingRows())[0].state).toBe("pending");
  });

  it("a yes heard twice, as two separate utterances, writes one record", async () => {
    const { elder } = await household();
    const { providers } = stubProviders([model("సరే.", bp), model("సరే.")]);
    await say(elder, providers, "I took my BP tablet", "y1", MORNING);
    await say(elder, providers, "yes", "y2", MORNING);
    await say(elder, providers, "yes", "y3", MORNING);
    expect(await active()).toHaveLength(1);
  });
});
