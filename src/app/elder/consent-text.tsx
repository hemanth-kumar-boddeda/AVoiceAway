import { CONSENT_TRANSLATIONS } from "./consent-translations";
import type { Lang } from "./i18n";

/** The disclosure the elder agrees to: a translation first when there is one, and always the recorded English wording. */
export function ConsentText({ lang, text, version }: { lang: Lang; text: string; version: string }) {
  const t = CONSENT_TRANSLATIONS[lang];
  const shown = t?.version === version ? t : null;
  return (
    <div className="flex flex-col gap-2" data-testid="consent-text">
      {shown && (
        <>
          <p lang={lang} data-testid="consent-translation">{shown.text}</p>
          <p lang={lang} className="muted text-sm">{shown.note}</p>
          <p lang={lang} className="text-sm font-semibold">{shown.original}</p>
        </>
      )}
      <p lang="en" className="muted text-sm">{text}</p>
    </div>
  );
}
