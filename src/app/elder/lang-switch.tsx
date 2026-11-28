"use client";

import { useRouter } from "next/navigation";
import { LANGS, type Lang } from "./i18n";

/** Always-visible language choice in each language's own script. Changes the screen and the default spoken language. */
export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  async function choose(code: Lang) {
    if (code === lang) return;
    const res = await fetch("/api/elder/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: code }) });
    if (res.ok) router.refresh();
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
