import { redirect } from "next/navigation";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { ConsentToggle, SignOutButton } from "../ui/actions";

export const dynamic = "force-dynamic";

export default async function ElderPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "elder") redirect("/caregiver");
  const overview = await getHouseholdOverview(user);

  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">Namaste, {user.displayName}</h1>
      </header>

      <section className="card flex flex-col items-center gap-3 text-center" aria-labelledby="voice-heading">
        <h2 id="voice-heading" className="sr-only">Talk to Saathi</h2>
        <button type="button" className="h-40 w-40 rounded-full bg-stone-300 text-xl font-bold text-stone-700" disabled aria-describedby="voice-status">
          Talk
        </button>
        <p id="voice-status" className="text-stone-700">Voice conversation is not available yet. It arrives in the next build.</p>
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="consent-heading">
        <h2 id="consent-heading" className="text-lg font-bold">Sharing with family</h2>
        <p>{CARE_SHARING_CONSENT.text}</p>
        <p data-testid="consent-state" className="font-semibold">
          {overview.consentActive ? "You are sharing with your family." : "You are not sharing yet."}
        </p>
        <ConsentToggle granted={overview.consentActive} />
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
