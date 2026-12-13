"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArtWelcome } from "../ui/art";
import { Icon } from "../ui/glyph";
import { LANGS, type Lang } from "./i18n";

const HINT: Record<Lang, string> = { "te-IN": "Telugu · తెలుగులో మాట్లాడండి", "hi-IN": "Hindi · हिन्दी में बोलिए", "en-IN": "English · Speak in English" };

/**
 * The very first screen: the elder picks a language before anything is said aloud. Each choice is written in its own script, so it can
 * be read without knowing the others. Choosing saves it (screen and spoken language) and the voice setup then starts in that language.
 */
export function LanguagePicker() {
  const router = useRouter();
  const [busy, setBusy] = useState<Lang | null>(null);
  const [failed, setFailed] = useState(false);
  async function choose(code: Lang) {
    setBusy(code);
    setFailed(false);
    const res = await fetch("/api/elder/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: code }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else (setBusy(null), setFailed(true));
  }
  return (
    <section className="lang-pick" aria-labelledby="lang-pick-h" data-testid="language-picker">
      <ArtWelcome />
      <h1 id="lang-pick-h" className="lang-pick-title">Choose your language<small>మీ భాష · आपकी भाषा</small></h1>
      <div className="lang-pick-list" role="group" aria-labelledby="lang-pick-h" data-busy={busy ? "1" : undefined}>
        {LANGS.map((l) => (
          <button key={l.code} type="button" lang={l.code} className="lang-card" disabled={busy !== null} aria-busy={busy === l.code} onClick={() => void choose(l.code)} data-testid={`pick-${l.code}`}>
            <span className="lang-card-text">
              <span className="lang-card-name">{l.native}</span>
              <span className="lang-card-hint">{HINT[l.code]}</span>
            </span>
            <span className="lang-card-go" aria-hidden="true">{busy === l.code ? <span className="lang-card-wait" /> : <Icon name="chevron" size={26} />}</span>
          </button>
        ))}
      </div>
      {failed && <p role="alert" className="lang-pick-err">Could not save your choice. Check the connection and tap again.</p>}
    </section>
  );
}
