"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Props = {
  language: "te-IN" | "hi-IN" | "en-IN";
  voice: "female" | "male";
  address: "respectful" | "amma" | "nanna";
  sharing: boolean;
  consentText: string;
};

const LANGS: [Props["language"], string, string][] = [
  ["te-IN", "తెలుగు", "Telugu"],
  ["hi-IN", "हिन्दी", "Hindi"],
  ["en-IN", "English", "English"],
];

async function post(url: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    return (await res.json().catch(() => null))?.error?.message ?? `Request failed (${res.status}).`;
  } catch {
    return "Network error. Check your connection and try again.";
  }
}

/**
 * First-run setup, in plain steps. It sits above the voice screen and never blocks it: "Not now" closes it for good,
 * and every choice is saved as soon as it is made, so leaving halfway keeps what was chosen.
 */
export function Onboarding({ language, voice, address, sharing, consentText }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState(language);
  const [v, setV] = useState(voice);
  const [a, setA] = useState(address);
  const [share, setShare] = useState(sharing);
  const [note, setNote] = useState<string | null>(null);
  const [hearing, setHearing] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  async function save(url: string, body: unknown) {
    setNote(null);
    const err = await post(url, body);
    if (err) setNote(err);
    return !err;
  }
  async function finish() {
    await post("/api/elder/setup", { onboarded: true });
    router.refresh();
  }
  async function hear(which: "female" | "male") {
    setNote(null);
    setHearing(true);
    try {
      const res = await fetch(`/api/voice/sample?voice=${which}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "The voice could not be played right now.");
      audio.current?.pause();
      audio.current = new Audio(URL.createObjectURL(await res.blob()));
      await audio.current.play();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The voice could not be played right now.");
    } finally {
      setHearing(false);
    }
  }

  const choice = (selected: boolean, onClick: () => void, label: string, testid: string, sub?: string) => (
    <button type="button" aria-pressed={selected} data-testid={testid} onClick={onClick} className={`btn-secondary min-h-16 flex-col text-xl ${selected ? "ring-4 ring-offset-2" : ""}`} style={selected ? { background: "var(--accent-soft)", borderColor: "var(--accent)" } : undefined}>
      {label}
      {sub && <span className="muted text-sm font-normal">{sub}</span>}
    </button>
  );

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="onboarding-heading" data-testid="onboarding">
      <div className="flex items-center justify-between gap-2">
        <h2 id="onboarding-heading" className="text-2xl font-bold">Set up Saathi</h2>
        {step > 0 && <p className="muted text-sm">Step {step} of 4</p>}
      </div>

      {step === 0 && (
        <>
          <p className="text-lg">A minute to make Saathi sound the way you like. You can change everything later, and you can skip this.</p>
          <button type="button" className="btn-primary text-xl" onClick={() => setStep(1)} data-testid="ob-start">Start</button>
          <button type="button" className="btn-secondary" onClick={() => void finish()} data-testid="ob-skip">Not now</button>
        </>
      )}

      {step === 1 && (
        <>
          <p className="text-lg font-semibold">Which language do you speak most?</p>
          <div className="grid gap-2">
            {LANGS.map(([code, native, english]) => choice(lang === code, () => void save("/api/elder/setup", { language: code }).then((ok) => ok && setLang(code)), native, `ob-lang-${code}`, english))}
          </div>
          <p className="muted text-sm">Saathi also understands Tenglish and Hinglish, and replies in the language you speak.</p>
        </>
      )}

      {step === 2 && (
        <>
          <p className="text-lg font-semibold">Which voice would you like to hear?</p>
          <div className="grid gap-3">
            {(["female", "male"] as const).map((w) => (
              <div key={w} className="flex flex-col gap-2">
                {choice(v === w, () => void save("/api/voice/preferences", { voice: w }).then((ok) => ok && setV(w)), w === "female" ? "A woman's voice" : "A man's voice", `ob-voice-${w}`)}
                <button type="button" className="btn-secondary min-h-12" disabled={hearing} onClick={() => void hear(w)} data-testid={`ob-hear-${w}`}>
                  {hearing ? "Playing…" : "Hear this voice"}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="text-lg font-semibold">How should Saathi call you?</p>
          <div className="grid gap-2">
            {choice(a === "respectful", () => void save("/api/voice/preferences", { address: "respectful" }).then((ok) => ok && setA("respectful")), "Respectfully, by name", "ob-address-respectful", "with గారు or जी")}
            {choice(a === "amma", () => void save("/api/voice/preferences", { address: "amma" }).then((ok) => ok && setA("amma")), "Affectionately, as Amma", "ob-address-amma", "అమ్మా")}
            {choice(a === "nanna", () => void save("/api/voice/preferences", { address: "nanna" }).then((ok) => ok && setA("nanna")), "Affectionately, as Nannagaru", "ob-address-nanna", "నాన్నగారు")}
          </div>
          <p className="muted text-sm">Saathi is always an AI. It does not pretend to be one of your relatives.</p>
        </>
      )}

      {step === 4 && (
        <>
          <p className="text-lg font-semibold">Share with your family?</p>
          <p>{consentText}</p>
          <p className="muted text-sm">Without this, your family is not told about alerts. You can change it any time below.</p>
          <div className="grid gap-2">
            {choice(share, () => void save("/api/consents", { granted: true }).then((ok) => ok && setShare(true)), "Yes, share with my family", "ob-share-yes")}
            {choice(!share, () => void save("/api/consents", { granted: false }).then((ok) => ok && setShare(false)), "Not yet", "ob-share-no")}
          </div>
        </>
      )}

      {note && <p role="alert" style={{ color: "var(--danger)" }}>{note}</p>}

      {step > 0 && (
        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1" onClick={() => setStep(step - 1)}>Back</button>
          {step < 4 ? (
            <button type="button" className="btn-primary flex-1" onClick={() => setStep(step + 1)} data-testid="ob-next">Next</button>
          ) : (
            <button type="button" className="btn-primary flex-1" onClick={() => void finish()} data-testid="ob-done">Finish</button>
          )}
        </div>
      )}
      {step > 0 && (
        <button type="button" className="muted text-base underline" onClick={() => void finish()} data-testid="ob-skip">Skip the rest</button>
      )}
    </section>
  );
}
