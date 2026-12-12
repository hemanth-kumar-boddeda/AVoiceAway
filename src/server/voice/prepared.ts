/**
 * VOICE_STREAMING: turns prepared while the person may still be about to continue speaking.
 * The browser sends the utterance after a short silence (a "tentative end"); the server runs speech-to-text, the model and every
 * check at once, then WAITS before writing anything. If the longer end-of-speech silence confirms, the commit opens the gate and
 * the stored reply is returned straight away. If the person resumes, the preparation is cancelled and nothing was ever written.
 */
export type Prepared<R> = { key: string; elderId: string; bytes: number; result: Promise<R>; commit(): void; cancel(): void };

const GATE_WAIT_MS = 5000; // a prepared turn nobody confirms is abandoned
const live = new Map<string, Prepared<unknown>>();

export const enabled = (env: Record<string, string | undefined> = process.env) => env.VOICE_STREAMING?.trim() === "1";

export function prepare<R>(key: string, elderId: string, bytes: number, run: (gate: () => Promise<void>, signal: AbortSignal) => Promise<R>): Prepared<R> {
  for (const old of [...live.values()]) if (old.elderId === elderId) old.cancel(); // one speculation per person
  const stop = new AbortController();
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gate = () =>
    Promise.race([
      opened,
      new Promise<void>((_, reject) => {
        timer = setTimeout(() => reject(new Error("prepared turn was never confirmed")), GATE_WAIT_MS);
        stop.signal.addEventListener("abort", () => reject(new Error("prepared turn cancelled")), { once: true });
      }),
    ]).finally(() => clearTimeout(timer));
  const result = run(gate, stop.signal);
  result.catch(() => undefined); // a cancelled preparation is expected, never an unhandled rejection
  const entry: Prepared<R> = {
    key, elderId, bytes, result,
    commit: () => { clearTimeout(timer); open(); },
    cancel: () => { stop.abort(); live.delete(key); },
  };
  live.set(key, entry);
  void result.then(() => live.delete(key), () => live.delete(key));
  return entry;
}

/** The prepared turn for this key and person, or null. Another person's key is never returned. */
export const find = (key: string, elderId: string): Prepared<unknown> | null => {
  const e = live.get(key);
  return e && e.elderId === elderId ? e : null;
};

/** A request-rate guard for speculation: the free Gemini tier allows 15 requests a minute, and a real turn must always have room. */
export function createQuota(limitPerMinute = 15, reserve = 6, now: () => number = Date.now) {
  const stamps: number[] = [];
  const prune = () => { const cut = now() - 60_000; while (stamps.length && stamps[0] < cut) stamps.shift(); };
  return {
    note() { stamps.push(now()); },
    used() { prune(); return stamps.length; },
    /** Speculation may use only what is left after the reserve kept for confirmed turns. */
    speculationAllowed() { prune(); return stamps.length + reserve < limitPerMinute; },
  };
}
export const geminiQuota = createQuota(Number(process.env.VOICE_LLM_RPM) || 15, 6);
