/**
 * Work a request starts but does not wait for (today: sending the family's alert after a spoken emergency, so the elder hears the
 * 112 guidance without waiting on Twilio). Each job is tracked so it can be awaited: by tests before they reset the database, and by
 * anything that needs the process quiet. Failures are logged by the caller's own catch; they never reach the request.
 */
const running = new Set<Promise<unknown>>();

export function runInBackground(job: Promise<unknown>): void {
  const tracked = job.finally(() => running.delete(tracked));
  running.add(tracked);
  tracked.catch(() => undefined);
}

/** Resolves once every background job started so far (and any they started) has finished. */
export async function settleBackground(): Promise<void> {
  while (running.size) await Promise.allSettled([...running]);
}
