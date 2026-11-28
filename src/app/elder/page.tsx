import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { providerStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { getSharing } from "@/server/consent";
import { CompanionChoices, ConsentToggle, SharingChoices, SignOutButton } from "../ui/actions";
import { getPersona, getSetup } from "@/server/voice/persona";
import { proactiveEnabled } from "@/server/proactive/scheduler";
import { AlertsPanel } from "./alerts-panel";
import { EmergencyBar } from "./emergency-bar";
import { Onboarding } from "./onboarding";
import { VoicePanel } from "./voice-panel";

export const dynamic = "force-dynamic";

export default async function ElderPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  const overview = await getHouseholdOverview(user);
  const sharing = await getSharing(user.householdId);
  const persona = await getPersona(user.userId);
  const setup = await getSetup(user.userId);
  const proactiveOn = await proactiveEnabled(user.userId);
  const providers = providerStatus();
  const llm = selectLlm();
  const missing = [!providers.sarvam.configured && "SARVAM_API_KEY not set", !llm.provider && llm.problem].filter(Boolean) as string[];

  return (
    <div className="with-bar flex flex-col gap-6">
      <header className="text-center">
        <h1 className="text-4xl font-bold">Namaste, {user.displayName}</h1>
      </header>

      <VoicePanel micAvailable={missing.length === 0} textAvailable={Boolean(llm.provider)} missing={missing} />

      {!setup.onboarded && <Onboarding language={setup.language} voice={persona.voice} address={persona.address} sharing={overview.consentActive} consentText={CARE_SHARING_CONSENT.text} />}

      <AlertsPanel proactiveOn={proactiveOn} />

      <CompanionChoices voice={persona.voice} style={persona.style} address={persona.address} />

      <section className="card flex flex-col gap-3" aria-labelledby="consent-heading">
        <h2 id="consent-heading" className="text-lg font-bold">Sharing with family</h2>
        <p>{CARE_SHARING_CONSENT.text}</p>
        <p data-testid="consent-state" className="font-semibold">
          {overview.consentActive ? "You are sharing with your family." : "You are not sharing yet."}
        </p>
        <ConsentToggle granted={overview.consentActive} />
        {overview.consentActive && <SharingChoices medication={sharing.medication} wellness={sharing.wellness} />}
      </section>

      <p className="muted text-sm">
        Call 112 opens your phone dialer; Saathi does not contact emergency services for you. Alert my family tells your family through the app, and by text or call if they set up a phone.
      </p>

      <SignOutButton />
      <EmergencyBar />
    </div>
  );
}
