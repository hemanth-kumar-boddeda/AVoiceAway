import { appendFile } from "node:fs/promises";

/**
 * Optional latency log for physical voice tests: set VOICE_TIMING_LOG to a file path and VOICE_ENGINE_LABEL to a name for this
 * server (for example v3-ritu). Rows hold numbers and the label only, never words, ids or audio. Without VOICE_TIMING_LOG nothing is written.
 */
export async function appendTiming(row: Record<string, number | string>) {
  const file = process.env.VOICE_TIMING_LOG?.trim();
  if (!file) return;
  try {
    await appendFile(file, JSON.stringify({ t: Date.now(), engine: process.env.VOICE_ENGINE_LABEL?.trim() || "unlabelled", ...row }) + "\n");
  } catch {
    /* measuring must never break a conversation */
  }
}
