import Link from "next/link";
import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { UNSET_ELDER_NAME } from "@/server/demo";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { getPersona, getSetup, getUiLanguage } from "@/server/voice/persona";
import { proactiveEnabled } from "@/server/proactive/scheduler";
import { AlertsPanel } from "./alerts-panel";
import { EmergencyBar } from "./emergency-bar";
import { Onboarding } from "./onboarding";
import { greeting, words } from "./i18n";
import { VoicePanel } from "./voice-panel";
import { VoiceStrip } from "./voice-session";
import { LangSwitch } from "./lang-switch";
import { BrandMark } from "../ui/brand-mark";
import { SceneShell } from "./scene-art";
import { LanguagePicker } from "./language-picker";
import { initialScene } from "@/lib/scene";
import { DocLang } from "./doc-lang";
import { getMyDay } from "@/server/care/my-day";
import { Icon } from "../ui/glyph";

export const dynamic = "force-dynamic";

/**
 * The elder's home, sized like a phone app: language, menu, a greeting, the living orb, ONE large Talk button, a quiet way to type,
 * and the emergency row. Everything else (My Day, memory, voice, sharing, settings) lives on its own screen behind the menu.
 */
export default async function ElderPage({ searchParams }: { searchParams: Promise<{ form?: string; stage?: string }> }) {
  const sp = await searchParams;
  const form = sp.form === "1";
  const stage = sp.stage === "1";
  const user = await currentUser("elder");
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  const [overview, persona, setup, lang, proactiveOn, day] = await Promise.all([
    getHouseholdOverview(user),
    getPersona(user.userId),
    getSetup(user.userId),
    getUiLanguage(user.userId),
    proactiveEnabled(user.userId),
    getMyDay(user),
  ]);
  // The care glance: the next medicine nobody has reported yet, and whether the day is shared. Both come from stored records only.
  const next = day.slots.find((s) => s.state === "not_told_yet");
  const scene = initialScene({ onboarded: setup.onboarded, step: null });
  const w = words(lang);
  // First run: nothing is said, and no language assumed, until the elder has picked one.
  const pickLanguage = !setup.onboarded && !setup.languageChosen && !form && !stage;

  return (
    <div className="elder-stage" lang={lang}>
      <DocLang lang={lang} />
      <SceneShell initial={scene} lang={lang} stage={stage}>
        <div className="app-top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="app-brand" aria-hidden="true"><BrandMark height={30} />AVoiceAway</span>
          {!pickLanguage && (
            <Link href="/elder/more" className="menu-btn" data-testid="menu-link">
              <Icon name="user" size={26} />
              <span className="sr-only">{w.menu}: {w.profile}</span>
            </Link>
          )}
        </div>

        {pickLanguage ? (
          <LanguagePicker />
        ) : form ? (
          <div className="sub-body">
            <VoiceStrip />
            <Onboarding language={setup.language} lang={lang} name={setup.name ?? (user.displayName === UNSET_ELDER_NAME ? "" : user.displayName)} voice={persona.voice} address={persona.address} sharing={overview.consentActive} consentText={CARE_SHARING_CONSENT.text} consentVersion={CARE_SHARING_CONSENT.textVersion} />
          </div>
        ) : (
          <>
            <header className="bite-hero greet">
              <h1 className="greeting bite-kicker">{greeting(lang, setup.name ?? (user.displayName === UNSET_ELDER_NAME ? null : user.displayName), persona.address)}</h1>
              <p className="bite-headline" data-testid="hero-headline"><span>{w.heroA}</span> <span>{w.heroB}</span></p>
              {!setup.onboarded && <p className="greet-sub">{w.setupHint}</p>}
            </header>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="bite-art" src="/illustrations/bite/amma-home.webp" alt="" width={450} height={562} draggable={false} />
            <VoicePanel
              glance={setup.onboarded && !stage ? (
                <nav className="glance" aria-label={w.dayHeading} data-testid="care-glance">
                  {next && (
                    <Link href="/elder/day" className="glance-item" data-testid="glance-next">
                      <Icon name="pill" size={20} />
                      <span>
                        <small>{w.glanceNext}</small>
                        <b lang="und">{next.medication}</b> <span className="glance-time">{next.dueTime}</span>
                      </span>
                    </Link>
                  )}
                  <Link href="/elder/sharing" className="glance-item" data-on={overview.consentActive} data-testid="glance-privacy">
                    <Icon name={overview.consentActive ? "share" : "lock"} size={20} />
                    <span>{overview.consentActive ? w.glanceShared : w.glancePrivate}</span>
                  </Link>
                </nav>
              ) : null}
            >
              <AlertsPanel proactiveOn={proactiveOn} lang={lang} part="prompts" />
              {/* On the home screen only while setup is unfinished (a second line here would push the greeting off); the menu always has it. */}
              {!setup.onboarded && (
                <Link href="/elder?form=1" className="quiet-link manual-link" data-testid="setup-form-link">
                  {w.setupForm}
                </Link>
              )}
            </VoicePanel>
          </>
        )}

        {!pickLanguage && !form && <div className="bite-lang"><LangSwitch lang={lang} label={w.langLabel} stage={stage} /></div>}
        <EmergencyBar lang={lang} dock={setup.onboarded && !form && !pickLanguage} />
        <p className="demo-note">{w.demoNote}</p>
      </SceneShell>
    </div>
  );
}
