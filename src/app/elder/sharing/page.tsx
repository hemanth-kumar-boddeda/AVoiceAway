import { CARE_SHARING_CONSENT, getSharing } from "@/server/consent";
import { getHouseholdOverview } from "@/server/household";
import { ConsentToggle, SharingChoices } from "../../ui/actions";
import { ConsentText } from "../consent-text";
import { loadElder, SubScreen } from "../shell";

export const dynamic = "force-dynamic";

export default async function SharingPage() {
  const { user, lang, w } = await loadElder();
  const [overview, sharing] = await Promise.all([getHouseholdOverview(user), getSharing(user.householdId)]);
  return (
    <SubScreen lang={lang} title={w.sharingHeading} back="/elder/more" backLabel={w.back}>
      <section className="flex flex-col gap-3" aria-label={w.sharingHeading}>
        {/* What is true now comes first; the full wording still sits above the button that agrees to it. */}
        <p data-testid="consent-state" className="text-lg font-bold">
          {overview.consentActive ? w.sharingOn : w.sharingOff}
        </p>
        <p>{w.sharingBlurb}</p>
        <ConsentText lang={lang} text={CARE_SHARING_CONSENT.text} version={CARE_SHARING_CONSENT.textVersion} />
        <ConsentToggle granted={overview.consentActive} lang={lang} />
        {overview.consentActive && <SharingChoices medication={sharing.medication} wellness={sharing.wellness} lang={lang} />}
      </section>
    </SubScreen>
  );
}
