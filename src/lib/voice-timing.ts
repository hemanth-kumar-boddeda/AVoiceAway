/**
 * Numeric voice timings kept in this browser only, for latency testing. By construction a row holds its kind and numbers:
 * never words, ids or audio. Definitions are in docs/voice-ab-test.md.
 */
export type TimingRow = { kind: "turn" | "barge" } & Record<string, number | string>;
const KEY = "avoiceaway.voiceTimings";
const LIMIT = 300;

export function addTiming(rows: TimingRow[], row: { kind: "turn" | "barge" } & Record<string, unknown>): TimingRow[] {
  const numbers = Object.entries(row).flatMap(([k, v]) => (typeof v === "number" && Number.isFinite(v) ? [[k, Math.round(v)] as const] : []));
  return [...rows, { kind: row.kind, ...Object.fromEntries(numbers) } as TimingRow].slice(-LIMIT);
}

export function recordTiming(row: Parameters<typeof addTiming>[1]) {
  try {
    const rows = addTiming(JSON.parse(localStorage.getItem(KEY) ?? "[]"), row);
    localStorage.setItem(KEY, JSON.stringify(rows));
    const last = rows[rows.length - 1];
    console.info("[voice-timing]", JSON.stringify(last));
    // Saved by the server when it has a timing log (VOICE_TIMING_LOG); otherwise it answers 204 and does nothing.
    void fetch("/api/voice/timing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(last), keepalive: true }).catch(() => {});
  } catch {
    /* storage blocked or full: measuring must never break a conversation */
  }
}
