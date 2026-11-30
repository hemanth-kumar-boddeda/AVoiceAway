export async function register() {
  // The scheduler needs Node and a database. AVOICEAWAY_SCHEDULER=off turns it off (tests, or an external cron calling /api/internal/tick).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.AVOICEAWAY_SCHEDULER !== "off") {
    const { startScheduler } = await import("@/server/proactive/timer");
    startScheduler();
  }
}
