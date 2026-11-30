import { dispatchDue, escalateDue } from "@/server/alerts/service";
import { telephonyFromEnv, type Telephony } from "@/server/alerts/telephony";
import { materializePrompts, settlePrompts } from "./scheduler";

type State = { lastTickAt: string | null; lastError: string | null; running: boolean };
const state: State = ((globalThis as unknown as { avoiceawayScheduler?: State }).avoiceawayScheduler ??= { lastTickAt: null, lastError: null, running: false });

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
  // Each step runs on its own: a failure in reminders must never stop alert escalation or sending. The first error is
  // still reported (state.lastError) and rethrown after every step has had its turn.
  const errors: unknown[] = [];
  const step = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (err) {
      errors.push(err);
      return null;
    }
  };
  const prompts = await step(() => materializePrompts(now));
  const settled = await step(() => settlePrompts(now));
  const escalation = await step(() => escalateDue(now));
  const sent = await step(() => dispatchDue(telephony, now));
  if (errors.length) {
    const first = errors[0];
    state.lastError = first instanceof Error ? first.message.slice(0, 200) : "tick failed";
    throw first;
  }
  state.lastTickAt = now.toISOString();
  state.lastError = null;
  return { prompts: prompts!, settled: settled!, escalation: escalation!, sent: sent! }; // no errors above, so every step returned
}
