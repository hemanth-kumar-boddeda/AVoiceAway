import { redirect } from "next/navigation";
import { listDevices } from "@/server/auth/sessions";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { listDrafts } from "@/server/care/med-drafts";
import { listContacts } from "@/server/care/contacts";
import { hasActiveConsent } from "@/server/consent";
import { AlertsPanel } from "./alerts-panel";
import { DraftsPanel } from "./drafts-panel";
import { CompletePanel } from "./contacts-panel";
import { CaregiverDashboard } from "./dashboard";
import { ThemeToggle } from "../ui/theme-toggle";
import { DemoStrip } from "../ui/demo-strip";
import { ServiceStatus } from "../ui/service-status";
import { InviteButton, RevokeDeviceButton, SignOutButton, VerifyProvidersButton } from "../ui/actions";

export const dynamic = "force-dynamic";

export default async function CaregiverPage() {
  const user = await currentUser("caregiver");
  if (!user) redirect("/");
  if (user.role !== "caregiver") redirect("/elder");

  const overview = await getHouseholdOverview(user);
  const devices = await listDevices(user);
  const drafts = await listDrafts(user);
  const shared = await hasActiveConsent(user.householdId);
  const contacts = shared ? await listContacts(user) : [];

  return (
    <>
      <DemoStrip />
      <div className="page-wide">
        <header className="mb-5 flex items-center justify-between gap-3">
          <span className="wordmark">AVoiceAway</span>
          <p className="eyebrow">Caregiver · {user.displayName}</p>
        </header>

        <h1 className="page-title">{overview.elderName}</h1>
        {overview.isSyntheticDemo && (
          <p className="eyebrow mt-1">
            {overview.name} · expires {overview.expiresAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
          </p>
        )}

        <div className="mt-5 flex flex-col gap-6">
          <AlertsPanel />

          <DraftsPanel drafts={drafts} elderName={overview.elderName} />

          {shared && <CompletePanel contacts={contacts} elderName={overview.elderName} />}

          <CaregiverDashboard elderName={overview.elderName} />

          <h2 className="settings-heading">Devices and settings</h2>
          <div className="cg-cols" style={{ marginTop: 0 }}>
            <div className="flex flex-col gap-6">
              <section className="flex flex-col gap-3" aria-labelledby="pair-heading">
                <h2 id="pair-heading" className="text-lg">Add a device</h2>
                <InviteButton role="elder" label={`Pair ${overview.elderName}'s phone`} />
                <InviteButton role="caregiver" label="Invite another caregiver" />
              </section>

              <section aria-labelledby="devices-heading">
                <h2 id="devices-heading" className="mb-2 text-lg">Paired devices</h2>
                <ul className="plain-list">
                  {devices.map((d) => (
                    <li key={d.sessionId} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {d.displayName} · {d.deviceLabel}
                        {d.sessionId === user.sessionId && " (this device)"}
                        {d.revokedAt && " · signed out"}
                      </span>
                      {!d.revokedAt && d.sessionId !== user.sessionId && <RevokeDeviceButton sessionId={d.sessionId} label="Sign out" />}
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <div className="flex flex-col gap-6">
              <section className="flex flex-col gap-2" aria-label="Colours">
                <h2 className="text-lg">Colours</h2>
                <ThemeToggle />
              </section>
              <section className="flex flex-col gap-2" aria-labelledby="providers-heading">
                <h2 id="providers-heading" className="text-lg">Voice services</h2>
                <p className="muted text-sm">Makes a few tiny real calls to confirm the keys work. Limited to 6 checks per hour.</p>
                <VerifyProvidersButton />
                <ServiceStatus />
              </section>
              <SignOutButton />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
