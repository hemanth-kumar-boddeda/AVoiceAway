import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { providerStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { getSharing } from "@/server/consent";
import { CompanionChoices, ConsentToggle, SharingChoices, SignOutButton } from "../ui/actions";
import { getPersona } from "@/server/voice/persona";
import { proactiveEnabled } from "@/server/proactive/scheduler";
import { AlertsPanel } from "./alerts-panel";
import { VoicePanel } from "./voice-panel";

export const dynamic = "force-dynamic";

export default async function ElderPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  const overview = await getHouseholdOverview(user);
  const sharing = await getSharing(user.householdId);
  const persona = await getPersona(user.userId);
  const proactiveOn = await proactiveEnabled(user.userId);
  const providers = providerStatus();
  const llm = selectLlm();
  const missing = [!providers.sarvam.configured && "SARVAM_API_KEY not set", !llm.provider && llm.problem].filter(Boolean) as string[];

  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">Namaste, {user.displayName}</h1>
      </header>

      <VoicePanel micAvailable={missing.length === 0} textAvailable={Boolean(llm.provider)} missing={missing} />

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

      <section className="card flex flex-col gap-2" aria-labelledby="emergency-heading">
        <h2 id="emergency-heading" className="text-lg font-bold">Emergency</h2>
        <a href="tel:112" className="btn bg-red-700 text-2xl text-white hover:bg-red-800">
          Call 112
        </a>
        <p className="text-sm text-stone-700">This opens your phone dialer. Saathi does not contact emergency services for you.</p>
      </section>

      <SignOutButton />
    </>
  );
}
