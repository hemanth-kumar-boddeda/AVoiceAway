import { redirect } from "next/navigation";
import { listDevices } from "@/server/auth/sessions";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { AlertsPanel } from "./alerts-panel";
import { CaregiverDashboard } from "./dashboard";
import { ThemeToggle } from "../ui/theme-toggle";
import { InviteButton, RevokeDeviceButton, SignOutButton, VerifyProvidersButton } from "../ui/actions";

export const dynamic = "force-dynamic";

export default async function CaregiverPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "caregiver") redirect("/elder");

  const overview = await getHouseholdOverview(user);
  const devices = await listDevices(user);

  return (
    <>
      <header>
        <div className="mb-2 flex justify-end"><ThemeToggle /></div>
        <p className="text-stone-700">Caregiver · {user.displayName}</p>
        <h1 className="text-3xl font-bold">{overview.elderName}</h1>
        {overview.isSyntheticDemo && (
          <p className="mt-1 text-sm text-stone-700">
            {overview.name} · expires {overview.expiresAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
          </p>
        )}
      </header>

      <AlertsPanel />

      <CaregiverDashboard elderName={overview.elderName} />

      <h2 className="settings-heading">Devices and services</h2>
      <section className="card flex flex-col gap-3" aria-labelledby="pair-heading">
        <h2 id="pair-heading" className="text-lg font-bold">Add a device</h2>
        <InviteButton role="elder" label={`Pair ${overview.elderName}'s phone`} />
        <InviteButton role="caregiver" label="Invite another caregiver" />
      </section>

      <section className="card" aria-labelledby="devices-heading">
        <h2 id="devices-heading" className="mb-2 text-lg font-bold">Paired devices</h2>
        <ul className="flex flex-col gap-3">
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

      <section className="card flex flex-col gap-2" aria-labelledby="providers-heading">
        <h2 id="providers-heading" className="text-lg font-bold">Voice services</h2>
        <p className="text-sm text-stone-700">Makes a few tiny real calls to confirm the keys work. Limited to 6 checks per hour.</p>
        <VerifyProvidersButton />
      </section>

      <SignOutButton />
    </>
  );
}
