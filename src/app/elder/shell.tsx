import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/http";
import { getUiLanguage } from "@/server/voice/persona";
import { EmergencyBar } from "./emergency-bar";
import { words, type Lang } from "./i18n";
import { DocLang } from "./doc-lang";
import { ElderNav } from "./elder-nav";
import { VoiceStrip } from "./voice-session";

/** The signed-in elder and the language their screens are written in. Anyone else is sent away, exactly as the home screen does. */
export async function loadElder() {
  const user = await currentUser("elder");
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  const lang = await getUiLanguage(user.userId);
  return { user, lang, w: words(lang) };
}

/**
 * A phone-sized secondary screen: a big Back button, one title, content that scrolls, and the emergency row fixed at the bottom,
 * so Call 112 and "tell my family" are one tap away from every screen, never only from the home screen.
 */
export function SubScreen({ lang, title, back = "/elder", backLabel, children }: { lang: Lang; title: string; back?: string; backLabel: string; children: React.ReactNode }) {
  return (
    <div className="elder-stage" lang={lang}>
      <DocLang lang={lang} />
      <div className="app app-fixed">
        <div className="sub-top">
          <Link href={back} className="back">
            <span aria-hidden>←</span> {backLabel}
          </Link>
        </div>
        <VoiceStrip />
        <div className="sub-body">
          <h1 className="sub-title">{title}</h1>
          {children}
        </div>
        <EmergencyBar lang={lang} />
        <ElderNav lang={lang} />
      </div>
    </div>
  );
}
