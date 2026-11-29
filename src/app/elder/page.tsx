import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { providerStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { getSharing } from "@/server/consent";
import { CompanionChoices, ConsentToggle, SharingChoices, SignOutButton } from "../ui/actions";
import { getPersona, getSetup, getUiLanguage } from "@/server/voice/persona";
import { proactiveEnabled } from "@/server/proactive/scheduler";
import { getMyDay } from "@/server/care/my-day";
import { AlertsPanel } from "./alerts-panel";
import { MyDayPanel } from "./my-day";
import { MemoryPanel } from "./memory-panel";
import { listMemories } from "@/server/care/memory";
import { getDb } from "@/server/db";
import { EmergencyBar } from "./emergency-bar";
import { Onboarding } from "./onboarding";
import { LangSwitch } from "./lang-switch";
import { greeting, words } from "./i18n";
import { ThemeToggle } from "../ui/theme-toggle";
import { VoicePanel } from "./voice-panel";

export const dynamic = "force-dynamic";

export default async function ElderPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  // Independent reads run together (vercel-react-best-practices: async-parallel).
  const [overview, sharing, persona, setup, lang, proactiveOn, day, memories] = await Promise.all([
    getHouseholdOverview(user),
    getSharing(user.householdId),
    getPersona(user.userId),
    getSetup(user.userId),
    getUiLanguage(user.userId),
    proactiveEnabled(user.userId),
    getMyDay(user),
    listMemories(getDb(), user.userId),
  ]);
  const w = words(lang);
  const providers = providerStatus();
  const llm = selectLlm();
  const missing = [!providers.sarvam.configured && "SARVAM_API_KEY not set", !llm.provider && llm.problem].filter(Boolean) as string[];

  return (
    <div className="with-bar flex flex-col gap-6" lang={lang}>
      <header className="flex flex-col items-center gap-3 text-center" lang={lang}>
        <LangSwitch lang={lang} label={w.langLabel} />
        <h1 className="greeting">{greeting(lang, user.displayName, persona.address)}</h1>
      </header>

      {!setup.onboarded && <Onboarding language={setup.language} lang={lang} name={user.displayName} voice={persona.voice} address={persona.address} sharing={overview.consentActive} consentText={CARE_SHARING_CONSENT.text} />}

      <VoicePanel micAvailable={missing.length === 0} textAvailable={Boolean(llm.provider)} missing={missing} lang={lang} />

      <MyDayPanel day={day} lang={lang} />

      <MemoryPanel items={memories} lang={lang} />

      <AlertsPanel proactiveOn={proactiveOn} lang={lang} />

      <h2 className="settings-heading" lang={lang}>{w.settingsHeading}</h2>
      <div className="card flex flex-col gap-2" lang={lang}>
        <ThemeToggle label={w.themeLabel} dark={w.themeDark} light={w.themeLight} />
      </div>

      <CompanionChoices voice={persona.voice} style={persona.style} address={persona.address} lang={lang} />

      <section className="card flex flex-col gap-3" aria-labelledby="consent-heading">
        <h2 id="consent-heading" className="text-lg font-bold">{w.sharingHeading}</h2>
        <p>{w.sharingBlurb}</p>
        <p className="muted text-sm">{CARE_SHARING_CONSENT.text}</p>
        <p data-testid="consent-state" className="font-semibold">
          {overview.consentActive ? w.sharingOn : w.sharingOff}
        </p>
        <ConsentToggle granted={overview.consentActive} lang={lang} />
        {overview.consentActive && <SharingChoices medication={sharing.medication} wellness={sharing.wellness} lang={lang} />}
      </section>

      <p className="muted text-sm">
        {w.barNote}
      </p>

      <SignOutButton lang={lang} />
      <EmergencyBar lang={lang} />
    </div>
  );
}
