import { markSchedulerRunning, runTick } from "./tick";

// DEMO_TICK_MS is only for a supervised recording; unset, the scheduler ticks every 15 s.
const INTERVAL_MS = Math.max(1_000, Number(process.env.DEMO_TICK_MS) || 15_000);

/** The in-process scheduler: ticks every 15 s for as long as the server runs, whether or not any browser is open. */
export function startScheduler() {
  const g = globalThis as unknown as { avoiceawayTimer?: ReturnType<typeof setInterval> };
  if (g.avoiceawayTimer || !process.env.DATABASE_URL) return;
  markSchedulerRunning();
  let busy = false;
  g.avoiceawayTimer = setInterval(() => {
    if (busy) return;
    busy = true;
    runTick()
      .catch((err) => console.error("[scheduler] tick failed:", err instanceof Error ? err.message : err))
      .finally(() => (busy = false));
  }, INTERVAL_MS);
  g.avoiceawayTimer.unref?.();
}
