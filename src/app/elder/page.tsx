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
import { ElderNav } from "./elder-nav";
import { SceneShell } from "./scene-art";
import { LanguagePicker } from "./language-picker";
import { initialScene } from "@/lib/scene";
import { DocLang } from "./doc-lang";
import { getMyDay } from "@/server/care/my-day";
import { Icon } from "../ui/glyph";
import { DayGlyph } from "../ui/art";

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
  // The household clock (India), not the server's: the sun shows from 6 in the morning to 7 in the evening.
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  const night = hour < 6 || hour >= 19;
  // First run: nothing is said, and no language assumed, until the elder has picked one.
  const pickLanguage = !setup.onboarded && !setup.languageChosen && !form && !stage;

  return (
    <div className="elder-stage" lang={lang}>
      <DocLang lang={lang} />
      <SceneShell initial={scene} lang={lang} stage={stage}>
        <div className="app-top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="app-brand" aria-hidden="true"><img src="/icons/icon-192.png" alt="" width={32} height={32} />AVoiceAway</span>
          {!pickLanguage && (
            <Link href="/elder/more" className="menu-btn" data-testid="menu-link">
              <Icon name="menu" size={22} />
              <span>{w.menu}</span>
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
            <header className="greet">
              <DayGlyph night={night} />
              <h1 className="greeting">{greeting(lang, setup.name ?? (user.displayName === UNSET_ELDER_NAME ? null : user.displayName), persona.address)}</h1>
              <p className="greet-sub">{setup.onboarded ? w.howToday : w.setupHint}</p>
            </header>
            <VoicePanel
              glance={setup.onboarded && !stage ? (
                <nav className="glance" aria-label={w.dayHeading} data-testid="care-glance">
                  {/* Each tile opens an existing screen; the small line under it is read from stored records only. */}
                  <Link href="/elder/day#medicines" className="tile" data-testid={next ? "glance-next" : "tile-meds"}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/illustrations/medicine.webp" alt="" width={44} height={44} />
                    <b>{w.tileMeds}</b>
                    <small lang="und">{next ? `${w.tileNext} ${next.dueTime}` : w.tileOpen}</small>
                  </Link>
                  <Link href="/elder/day" className="tile" data-testid="tile-day">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/illustrations/sun.webp" alt="" width={44} height={44} />
                    <b>{w.dayHeading}</b>
                    <small>{w.tileOpen}</small>
                  </Link>
                  <Link href="/elder/day#feeling" className="tile" data-testid="tile-well">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/illustrations/heart.webp" alt="" width={44} height={44} />
                    <b>{w.tileWell}</b>
                    <small>{w.tileOpen}</small>
                  </Link>
                  <Link href="/elder/sharing" className="tile" data-on={overview.consentActive} data-testid="glance-privacy">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/illustrations/home.webp" alt="" width={44} height={44} />
                    <b>{w.tileFamily}</b>
                    <small>{overview.consentActive ? w.tileShared : w.tileSharedOff}</small>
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

        <EmergencyBar lang={lang} />
        <p className="demo-note">{w.demoNote}</p>
        {setup.onboarded && !form && !stage && <ElderNav lang={lang} />}
      </SceneShell>
    </div>
  );
}
