import { markSchedulerRunning, runTick } from "./tick";

const INTERVAL_MS = 15_000;

/** The in-process scheduler: ticks every 15 s for as long as the server runs, whether or not any browser is open. */
export function startScheduler() {
  const g = globalThis as unknown as { saathiTimer?: ReturnType<typeof setInterval> };
  if (g.saathiTimer || !process.env.DATABASE_URL) return;
  markSchedulerRunning();
  let busy = false;
  g.saathiTimer = setInterval(() => {
    if (busy) return;
    busy = true;
    runTick()
      .catch((err) => console.error("[scheduler] tick failed:", err instanceof Error ? err.message : err))
      .finally(() => (busy = false));
  }, INTERVAL_MS);
  g.saathiTimer.unref?.();
}
