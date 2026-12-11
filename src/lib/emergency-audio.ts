/**
 * The browser's copy of the stored emergency-guidance recordings (finale hardening). While the page is online it asks once per
 * language for an APPROVED recording; if there is one, it keeps the bytes in memory, so the guidance can still be PLAYED if the
 * connection drops later. With no approved recording it keeps nothing and nothing is generated or paid for.
 *
 * What this does not do: it does not recognise an emergency offline (speech recognition runs on a server) and it does not send
 * any alert offline. Offline, the screen says the alert was NOT sent and Call 112 remains a plain phone dialer link.
 */
export type EmergencyLang = "te-IN" | "hi-IN" | "en-IN";
type Entry = { state: "loading" } | { state: "none" } | { state: "ready"; blob: Blob };

const held = new Map<EmergencyLang, Entry>();

/** Fetches each language at most once per page. Failures and "no recording" are remembered as none until the page reloads. */
export async function prefetchEmergencyAudio(langs: EmergencyLang[], fetcher: typeof fetch = fetch): Promise<void> {
  await Promise.all(
    [...new Set(langs)].map(async (lang) => {
      if (held.has(lang)) return;
      held.set(lang, { state: "loading" });
      try {
        const res = await fetcher(`/api/voice/emergency-audio?lang=${lang}`, { cache: "no-store" });
        const blob = res.ok && res.headers.get("x-avoiceaway-audio") === "prerecorded" ? await res.blob() : null;
        held.set(lang, blob && blob.size > 0 ? { state: "ready", blob } : { state: "none" });
      } catch {
        held.set(lang, { state: "none" });
      }
    }),
  );
}

/** The kept recording for this language, or null. Synchronous, so it works with no network at all. */
export function heldEmergencyAudio(lang: string): Blob | null {
  const e = held.get(lang as EmergencyLang);
  return e?.state === "ready" ? e.blob : null;
}

/** For tests. */
export function forgetEmergencyAudio() {
  held.clear();
}
