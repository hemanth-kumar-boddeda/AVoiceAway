"use client";

import { ArtWelcome } from "@/app/ui/art";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConsentText } from "./consent-text";
import { greeting, LANGS, words, type Lang } from "./i18n";

type Props = {
  language: Lang; // the spoken language the elder chose (or the default)
  lang: Lang; // the language this screen is written in
  name: string; // "" until the elder has given one
  voice: "female" | "male";
  address: "respectful" | "amma" | "nanna";
  sharing: boolean;
  consentText: string;
  consentVersion: string;
};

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
 * First-run setup, in plain steps and the elder's own script. It sits above the voice screen and never blocks it:
 * "Not now" closes it for good, and every choice is saved as soon as it is made, so leaving halfway keeps what was chosen.
 * Choosing a language rewrites this screen in that language straight away.
 */
export function Onboarding({ language, lang, name, voice, address, sharing, consentText, consentVersion }: Props) {
  const router = useRouter();
  const w = words(lang);
  const [step, setStep] = useState(0);
  const [spoken, setSpoken] = useState(language);
  const [v, setV] = useState(voice);
  const [a, setA] = useState(address);
  const [share, setShare] = useState(sharing);
  const [typedName, setTypedName] = useState(name);
  const savedName = useRef(name);
  const [note, setNote] = useState<string | null>(null);
  const [hearing, setHearing] = useState<string | null>(null);
  const [mic, setMic] = useState<"idle" | "granted" | "denied">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const first = useRef(true);
  // Each step replaces the last, so focus moves to the new step's title.
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus();
  }, [step]);

  async function save(url: string, body: unknown) {
    setNote(null);
    const err = await post(url, body);
    if (err) setNote(err);
    return !err;
  }
  // The name is saved on leaving its step. Blank or unchanged sends nothing.
  async function saveName() {
    const next = typedName.trim();
    if (!next || next === savedName.current) return true;
    setNote(null);
    const err = await post("/api/elder/setup", { name: next });
    if (err) setNote(w.obNameBad);
    else savedName.current = next;
    return !err;
  }
  async function goTo(n: number) {
    if (await saveName()) {
      setNote(null);
      setStep(n);
    }
  }
  async function finish() {
    if (!(await saveName())) return;
    await post("/api/elder/setup", { onboarded: true });
    router.replace("/elder"); // leaves ?form=1, so a form opened again from the menu also closes
    router.refresh();
  }
  async function hear(key: string, query: string) {
    setNote(null);
    setHearing(key);
    try {
      const res = await fetch(`/api/voice/sample?${query}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "The voice could not be played right now.");
      audio.current?.pause();
      audio.current = new Audio(URL.createObjectURL(await res.blob()));
      await audio.current.play();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The voice could not be played right now.");
    } finally {
      setHearing(null);
    }
  }

  const row = (selected: boolean, onClick: () => void, title: string, testid: string, sub?: string, right?: string, titleLang?: string) => (
    <button type="button" aria-pressed={selected} data-testid={testid} onClick={onClick} className={`choice ${selected ? "choice-on" : ""}`}>
      <span className="flex flex-col text-left">
        <span className="text-2xl font-semibold leading-tight" lang={titleLang}>{title}</span>
        {sub && <span className="muted text-base font-normal">{sub}</span>}
      </span>
      <span className="flex items-center gap-3">
        {right && <span className="muted text-base" lang={titleLang}>{right}</span>}
        <span className="dot" aria-hidden />
      </span>
    </button>
  );
  async function allowMic() {
    try {
      const m = await navigator.mediaDevices.getUserMedia({ audio: true });
      m.getTracks().forEach((t) => t.stop()); // only asking permission: nothing is recorded here
      setMic("granted");
    } catch {
      setMic("denied");
    }
  }
  const preview = (key: string, query: string, testid: string, label: string) => (
    <button type="button" className="preview-btn" disabled={hearing !== null} onClick={() => void hear(key, query)} data-testid={testid} aria-label={label}>
      <span aria-hidden>{hearing === key ? "…" : "▶"}</span>
    </button>
  );
  const pickLanguage = async (code: Lang) => {
    if (await save("/api/elder/setup", { language: code })) {
      setSpoken(code);
      router.refresh(); // the screen now speaks the new language
    }
  };

  return (
    <section className="flex flex-col gap-4" aria-labelledby="onboarding-heading" data-testid="onboarding" lang={lang}>
      <div className="flex items-center justify-between gap-2">
        <h1 id="onboarding-heading" ref={heading} tabIndex={-1} className="text-3xl outline-none">{w.obTitle}</h1>
        {step > 0 && <p className="text-base font-semibold" style={{ color: "var(--accent-text)" }}>{w.obStep.replace("{n}", String(step))}</p>}
      </div>
      {step === 0 && <ArtWelcome />}
      <div className="progress" aria-hidden>
        <span style={{ width: `${(step / 5) * 100}%` }} />
      </div>

      {step === 0 && (
        <>
          <p className="text-lg">{w.obIntro}</p>
          <button type="button" className="btn-primary text-xl" onClick={() => setStep(1)} data-testid="ob-start">{w.obStart}</button>
          <button type="button" className="btn-secondary" onClick={() => void finish()} data-testid="ob-skip">{w.obNotNow}</button>
        </>
      )}

      {step === 1 && (
        <>
          <p className="text-lg font-semibold">{w.obLangQ}</p>
          <div className="grid gap-2">
            {LANGS.map((l) => (
              <div key={l.code} className="flex items-stretch gap-2">
                <div className="flex-1">{row(spoken === l.code, () => void pickLanguage(l.code), l.native, `ob-lang-${l.code}`, `${l.english} · ${l.hello}`, undefined, l.code)}</div>
                {preview(`lang-${l.code}`, `voice=${v}&language=${l.code}`, `ob-preview-${l.code}`, `${w.obHear}: ${l.english}`)}
              </div>
            ))}
          </div>
          <p className="muted text-sm">{w.obLangNote}</p>
        </>
      )}

      {step === 2 && (
        <>
          <p className="text-lg font-semibold">{w.obVoiceQ}</p>
          <div className="grid gap-3">
            {(["female", "male"] as const).map((g) => (
              <div key={g} className="flex flex-col gap-2">
                {row(v === g, () => void save("/api/voice/preferences", { voice: g }).then((ok) => ok && setV(g)), g === "female" ? w.woman : w.man, `ob-voice-${g}`)}
                <button type="button" className="btn-secondary min-h-12" disabled={hearing !== null} onClick={() => void hear(g, `voice=${g}`)} data-testid={`ob-hear-${g}`}>
                  {hearing === g ? w.obPlaying : w.obHear}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="text-lg font-semibold">{w.obMicQ}</p>
          <button type="button" className="btn-primary text-xl" onClick={() => void allowMic()} disabled={mic === "granted"} data-testid="ob-mic-allow">{w.obMicAllow}</button>
          {mic === "granted" && <p role="status" className="text-lg font-semibold" data-testid="ob-mic-state">{w.obMicDone}</p>}
          {mic === "denied" && <p role="status" style={{ color: "var(--bad-ink)" }} data-testid="ob-mic-state">{w.obMicDenied}</p>}
          <p className="muted text-sm">{w.obMicNote}</p>
        </>
      )}

      {step === 4 && (
        <>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            {w.obName}
            <input value={typedName} onChange={(e) => setTypedName(e.target.value)} maxLength={60} autoComplete="given-name" className="field text-xl" data-testid="ob-name" />
            <span className="muted text-sm font-normal">{w.obNameHint}</span>
          </label>
          <p className="text-lg font-semibold">{w.obAddrQ}</p>
          <div className="grid gap-2">
            {(["respectful", "amma", "nanna"] as const).map((k) =>
              row(a === k, () => void save("/api/voice/preferences", { address: k }).then((ok) => ok && setA(k)), greeting(lang, typedName.trim(), k), `ob-address-${k}`, k === "respectful" ? w.addrResp : k === "amma" ? w.addrAmma : w.addrNanna),
            )}
          </div>
          <p className="muted text-sm">{w.aiNote}</p>
        </>
      )}

      {step === 5 && (
        <>
          <p className="text-lg font-semibold">{w.obShareQ}</p>
          <p>{w.sharingBlurb}</p>
          <ConsentText lang={lang} text={consentText} version={consentVersion} />
          <p className="muted text-sm">{w.obShareNote}</p>
          <div className="grid gap-2">
            {row(share, () => void (share || save("/api/consents", { granted: true }).then((ok) => ok && setShare(true))), w.shareYes, "ob-share-yes")}
            {row(!share, () => void (share && save("/api/consents", { granted: false }).then((ok) => ok && setShare(false))), w.obNotYet, "ob-share-no")}
          </div>
        </>
      )}

      {note && <p role="alert" data-testid="ob-note" style={{ color: "var(--bad-ink)" }}>{note}</p>}

      {step > 0 && (
        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1" onClick={() => void goTo(step - 1)}>{w.back}</button>
          {step < 5 ? (
            <button type="button" className="btn-primary flex-1" onClick={() => void goTo(step + 1)} data-testid="ob-next">{w.next}</button>
          ) : (
            <button type="button" className="btn-primary flex-1" onClick={() => void finish()} data-testid="ob-done">{w.finish}</button>
          )}
        </div>
      )}
      {step > 0 && (
        <button type="button" className="muted min-h-12 px-4 text-base underline" onClick={() => void finish()} data-testid="ob-skip">{w.skipRest}</button>
      )}
    </section>
  );
}
