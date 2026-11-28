import { dispatchDue, escalateDue } from "@/server/alerts/service";
import { telephonyFromEnv, type Telephony } from "@/server/alerts/telephony";
import { materializePrompts, settlePrompts } from "./scheduler";

type State = { lastTickAt: string | null; lastError: string | null; running: boolean };
const state: State = ((globalThis as unknown as { saathiScheduler?: State }).saathiScheduler ??= { lastTickAt: null, lastError: null, running: false });

/** What the scheduler has really done in this server process; shown to caregivers so a stopped scheduler is visible. */
export const schedulerStatus = () => ({ ...state });
export const markSchedulerRunning = () => void (state.running = true);

/**
 * One pass of everything that must happen with no one looking at a screen: create due reminders, settle answered or
 * unanswered ones, climb the escalation ladder, and send what is due. Every step is idempotent, so two instances or a
 * repeated call never double-send.
 */
export async function runTick(opts: { telephony?: Telephony; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const telephony = opts.telephony ?? telephonyFromEnv();
  try {
    const prompts = await materializePrompts(now);
    const settled = await settlePrompts(now);
    const escalation = await escalateDue(now);
    const sent = await dispatchDue(telephony, now);
    state.lastTickAt = now.toISOString();
    state.lastError = null;
    return { prompts, settled, escalation, sent };
  } catch (err) {
    state.lastError = err instanceof Error ? err.message.slice(0, 200) : "tick failed";
    throw err;
  }
}
