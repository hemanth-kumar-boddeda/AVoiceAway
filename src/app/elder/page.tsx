import Link from "next/link";
import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { UNSET_ELDER_NAME } from "@/server/demo";
import { providerStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { getPersona, getSetup, getUiLanguage } from "@/server/voice/persona";
import { proactiveEnabled } from "@/server/proactive/scheduler";
import { AlertsPanel } from "./alerts-panel";
import { EmergencyBar } from "./emergency-bar";
import { Onboarding } from "./onboarding";
import { LangSwitch } from "./lang-switch";
import { greeting, words } from "./i18n";
import { VoicePanel } from "./voice-panel";
import { SceneShell } from "./scene-art";
import { loadOnboarding } from "@/server/voice/onboarding";
import { initialScene } from "@/lib/scene";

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
  const [overview, persona, setup, lang, proactiveOn] = await Promise.all([
    getHouseholdOverview(user),
    getPersona(user.userId),
    getSetup(user.userId),
    getUiLanguage(user.userId),
    proactiveEnabled(user.userId),
  ]);
  const ob = await loadOnboarding(user.userId);
  const scene = initialScene({ onboarded: setup.onboarded, step: ob.state?.step ?? null });
  const w = words(lang);
  const providers = providerStatus();
  const llm = selectLlm();
  const missing = [!providers.sarvam.configured && "SARVAM_API_KEY not set", !llm.provider && llm.problem].filter(Boolean) as string[];

  return (
    <div className="elder-stage" lang={lang}>
      <SceneShell initial={scene} lang={lang} stage={stage}>
        <div className="app-top">
          <LangSwitch lang={lang} label={w.langLabel} stage={stage} />
          <Link href="/elder/more" className="menu-btn" data-testid="menu-link">
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
            {w.menu}
          </Link>
        </div>

        {form && !setup.onboarded ? (
          <div className="sub-body">
            <Onboarding language={setup.language} lang={lang} name={user.displayName === UNSET_ELDER_NAME ? "" : user.displayName} voice={persona.voice} address={persona.address} sharing={overview.consentActive} consentText={CARE_SHARING_CONSENT.text} />
          </div>
        ) : (
          <>
            <header className="greet">
              <h1 className="greeting">{greeting(lang, setup.name ?? (user.displayName === UNSET_ELDER_NAME ? null : user.displayName), persona.address)}</h1>
              <p className="greet-sub">{setup.onboarded ? w.howToday : w.setupHint}</p>
            </header>
            <VoicePanel micAvailable={missing.length === 0} textAvailable={Boolean(llm.provider) && setup.onboarded} missing={missing} lang={lang} onboarding={!setup.onboarded}>
              <AlertsPanel proactiveOn={proactiveOn} lang={lang} part="prompts" />
              {!setup.onboarded && (
                <Link href="/elder?form=1" className="quiet-link" data-testid="setup-form-link">
                  {w.setupForm}
                </Link>
              )}
            </VoicePanel>
          </>
        )}

        <EmergencyBar lang={lang} />
        <p className="demo-note">Synthetic demo · not a medical or emergency service</p>
      </SceneShell>
    </div>
  );
}
