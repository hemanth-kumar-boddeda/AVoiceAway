"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LANGS, type Lang } from "./i18n";

/** Always-visible language choice in each language's own script. Changes the screen and the default spoken language. */
export function LangSwitch({ lang, label, stage = false }: { lang: Lang; label: string; stage?: boolean }) {
  const locked = useLockedLanguage(stage);
  const router = useRouter();
  async function choose(code: Lang) {
    if (code === lang) return;
    const res = await fetch("/api/elder/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: code }) });
    if (res.ok) router.refresh();
  }
  // Recording view: once the elder has chosen a language it is the only one shown. Changing it is by voice ("speak Hindi") or from the menu.
  if (locked) {
    return (
      <div role="group" aria-label={label} className="seg" data-testid="lang-switch" data-locked="true">
        <span className="seg-locked" lang={locked.code}>{locked.native}</span>
      </div>
    );
  }
  return (
    <div role="group" aria-label={label} className="seg" data-testid="lang-switch">
      {LANGS.map((l) => (
        <button key={l.code} type="button" lang={l.code} aria-pressed={lang === l.code} onClick={() => void choose(l.code)} data-testid={`lang-${l.code}`}>
          {l.native}
        </button>
      ))}
    </div>
  );
}

/** The language the elder really chose, read from the same projection that feeds Care Intelligence; null until they have chosen. */
function useLockedLanguage(stage: boolean) {
  const [chosen, setChosen] = useState<(typeof LANGS)[number] | null>(null);
  useEffect(() => {
    if (!stage) return;
    let stop = false;
    const tick = async () => {
      if (stop || document.visibilityState !== "visible") return;
      const res = await fetch("/api/experience/feed?after=2147483647", { cache: "no-store" }).catch(() => null);
      if (!res?.ok || stop) return;
      const { profile } = (await res.json()) as { profile: { language: string | null; onboarded: boolean; step: string | null } };
      const done = profile.onboarded || (profile.step !== null && profile.step !== "language");
      setChosen(done ? (LANGS.find((l) => l.english === profile.language) ?? null) : null);
    };
    void tick();
    const t = setInterval(tick, 1500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [stage]);
  return chosen;
}
