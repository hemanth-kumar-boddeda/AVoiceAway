// One inexpensive live connectivity check: a 15-character text-to-speech request. Prints status, latency, estimated cost. Nothing else.
import { ledger, tts } from "./sarvam-lib.mjs";

const r = await tts({ text: "Namaste, hello.", tag: "connectivity" });
console.log({ status: r.status ?? null, skipped: r.skipped ?? null, headersMs: r.headersMs ?? null, totalMs: r.totalMs ?? null, audioBytes: r.audio?.length ?? 0, error: r.error ?? null });
console.log("estimated spent so far (INR):", ledger.estimatedSpentInr);
