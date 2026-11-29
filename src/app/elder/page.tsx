import Link from "next/link";
import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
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

export const dynamic = "force-dynamic";

/**
 * The elder's home, sized like a phone app: language, menu, a greeting, the living orb, ONE large Talk button, a quiet way to type,
 * and the emergency row. Everything else (My Day, memory, voice, sharing, settings) lives on its own screen behind the menu.
 */
export default async function ElderPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  const [overview, persona, setup, lang, proactiveOn] = await Promise.all([
    getHouseholdOverview(user),
    getPersona(user.userId),
    getSetup(user.userId),
    getUiLanguage(user.userId),
    proactiveEnabled(user.userId),
  ]);
  const w = words(lang);
  const providers = providerStatus();
  const llm = selectLlm();
  const missing = [!providers.sarvam.configured && "SARVAM_API_KEY not set", !llm.provider && llm.problem].filter(Boolean) as string[];

  return (
    <div className="elder-stage" lang={lang}>
      <div className="app app-fixed">
        <div className="app-top">
          <LangSwitch lang={lang} label={w.langLabel} />
          <Link href="/elder/more" className="menu-btn" data-testid="menu-link">
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
            {w.menu}
          </Link>
        </div>

        {!setup.onboarded ? (
          <div className="sub-body">
            <Onboarding language={setup.language} lang={lang} name={user.displayName} voice={persona.voice} address={persona.address} sharing={overview.consentActive} consentText={CARE_SHARING_CONSENT.text} />
          </div>
        ) : (
          <>
            <header className="greet">
              <h1 className="greeting">{greeting(lang, user.displayName, persona.address)}</h1>
              <p className="greet-sub">{w.howToday}</p>
            </header>
            <VoicePanel micAvailable={missing.length === 0} textAvailable={Boolean(llm.provider)} missing={missing} lang={lang}>
              <AlertsPanel proactiveOn={proactiveOn} lang={lang} part="prompts" />
            </VoicePanel>
          </>
        )}

        <EmergencyBar lang={lang} />
        <p className="demo-note">Synthetic demo · not a medical or emergency service</p>
      </div>
    </div>
  );
}
