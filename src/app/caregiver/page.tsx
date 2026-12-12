import { redirect } from "next/navigation";
import { elderLabel, UNNAMED_ELDER, UNSET_ELDER_NAME } from "@/server/demo";
import { listDevices } from "@/server/auth/sessions";
import { getHouseholdOverview } from "@/server/household";
import { currentUser } from "@/server/http";
import { listDrafts } from "@/server/care/med-drafts";
import { listContacts } from "@/server/care/contacts";
import { hasActiveConsent } from "@/server/consent";
import { CaregiverTabs } from "./mobile-tabs";
import { AlertsPanel } from "./alerts-panel";
import { SosBanner } from "./sos-banner";
import { DraftsPanel } from "./drafts-panel";
import { CompletePanel } from "./contacts-panel";
import { CaregiverDashboard } from "./dashboard";
import { ThemeToggle } from "../ui/theme-toggle";
import { DemoStrip } from "../ui/demo-strip";
import { ServiceStatus } from "../ui/service-status";
import { InviteButton, RevokeDeviceButton, SignOutButton, VerifyProvidersButton } from "../ui/actions";
import { Icon } from "../ui/glyph";

export const dynamic = "force-dynamic";

export default async function CaregiverPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const stage = (await searchParams).stage === "1"; // the recording stage: no pairing, settings, invitations or administrative text
  const user = await currentUser("caregiver");
  if (!user) redirect("/");
  if (user.role !== "caregiver") redirect("/elder");

  const overview = await getHouseholdOverview(user);
  const devices = await listDevices(user);
  const drafts = await listDrafts(user);
  const shared = await hasActiveConsent(user.householdId);
  const contacts = shared ? await listContacts(user) : [];
  const unnamed = overview.elderName === UNSET_ELDER_NAME || overview.elderName === UNNAMED_ELDER;

  const first = overview.elderName.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const initial = unnamed ? "?" : (Array.from(first)[0] ?? "?").toUpperCase();
  const expires = overview.expiresAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      {!stage && <DemoStrip />}
      {!stage && <SosBanner />}
      <div className="fam" data-stage={stage ? "1" : undefined} data-view={stage ? undefined : "today"}>
        {/* Household identity and the page map. On a phone this is the top of the page; from 1180 px it is a fixed sidebar. */}
        <aside className="fam-side" aria-label="Household">
          <p className="fam-brand">AVoiceAway</p>
          <div className="fam-house">
            <span className="fam-avatar" aria-hidden="true" data-unnamed={unnamed ? "1" : undefined}>{unnamed ? <Icon name="heart" size={22} /> : initial}</span>
            <div className="min-w-0">
              <h1 className="fam-elder">{stage ? (unnamed ? "The family day" : `${overview.elderName}’s day`) : unnamed ? "Your family connection" : overview.elderName}</h1>
              {!stage && !unnamed && (
                <p className="fam-meta" data-testid="elder-identity">
                  {[overview.ageYears ? `${overview.ageYears} years` : null, overview.language ? `Speaks ${overview.language}` : null, devices.some((d) => d.role === "elder" && !d.revokedAt) ? "Phone paired" : "No phone paired yet"].filter(Boolean).join(" · ")}
                </p>
              )}
              {overview.isSyntheticDemo && !stage && !unnamed && <p className="fam-meta">{overview.name} · demo expires {expires} IST</p>}
            </div>
          </div>
          {!stage && (
            <nav className="fam-nav" aria-label="On this page">
              <a href="#family-day"><Icon name="sun" size={20} />Their day</a>
              <a href="#alerts-heading"><Icon name="bell" size={20} />Alerts</a>
              {shared && <a href="#meds-heading"><Icon name="pill" size={20} />Medicines</a>}
              <a href="#sharing-heading"><Icon name="shield" size={20} />Sharing</a>
              <a href="#pair-heading"><Icon name="device" size={20} />Devices</a>
            </nav>
          )}
          {!stage && <p className="fam-you"><Icon name="heart" size={18} />Signed in as {user.displayName}, caregiver</p>}
        </aside>

        <div className="fam-main">
          {/* Alerts and medicine checks first (finale U3), then the day. */}
          <AlertsPanel />
          <div className="contents" data-pane="meds"><DraftsPanel drafts={drafts} elderName={overview.elderName} /></div>
          <CaregiverDashboard elderName={overview.elderName} unnamed={unnamed} paired={devices.some((d) => d.role === "elder" && !d.revokedAt)} setupDone={overview.setupDone} initial={initial} ageYears={overview.ageYears ?? null} language={overview.language ?? null} />

          {shared && <div className="contents" data-pane="sharing"><CompletePanel contacts={contacts} elderName={overview.elderName} stage={stage} /></div>}

          <section className="fam-settings" data-pane="devices" aria-labelledby="settings-heading" hidden={stage}>
            <h2 id="settings-heading" className="fam-h2">Devices and settings</h2>
            <div className="fam-grid-2">
              <div className="fam-panel flex flex-col gap-5">
                <section className="flex flex-col gap-3" aria-labelledby="pair-heading">
                  <h3 id="pair-heading" className="fam-h3">Add a device</h3>
                  <InviteButton role="elder" label={`Pair ${overview.elderName}'s phone`} />
                  <InviteButton role="caregiver" label="Invite another caregiver" />
                </section>
                <section aria-labelledby="devices-heading">
                  <h3 id="devices-heading" className="fam-h3 mb-2">Paired devices</h3>
                  <ul className="fam-list">
                    {devices.map((d) => (
                      <li key={d.sessionId}>
                        <Icon name="device" size={20} />
                        <span className="flex-1">
                          {d.role === "elder" ? elderLabel(d) : d.displayName}
                          <small>
                            {d.deviceLabel}
                            {d.sessionId === user.sessionId && " (this device)"}
                            {d.revokedAt && " · signed out"}
                          </small>
                        </span>
                        {!d.revokedAt && d.sessionId !== user.sessionId && <RevokeDeviceButton sessionId={d.sessionId} label="Sign out" />}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
              <div className="fam-panel flex flex-col gap-5">
                <section className="flex flex-col gap-2" aria-label="Colours">
                  <h3 className="fam-h3">Colours</h3>
                  <ThemeToggle />
                </section>
                <details className="advanced" data-testid="advanced-settings">
                  <summary>Advanced settings</summary>
                  <section className="mt-3 flex flex-col gap-2" aria-labelledby="providers-heading">
                    <h3 id="providers-heading" className="fam-h3">Voice services</h3>
                    <p className="muted text-sm">Makes a few tiny real calls to confirm the keys work. Limited to 6 checks per hour.</p>
                    <VerifyProvidersButton />
                    <ServiceStatus />
                  </section>
                </details>
                <SignOutButton />
              </div>
            </div>
          </section>
        </div>
        {!stage && (
          <CaregiverTabs
            tabs={[
              { id: "family-day", label: "Today", icon: "sun" },
              { id: "alerts-heading", label: "Alerts", icon: "bell" },
              ...(shared ? [{ id: "meds-heading", label: "Medicines", icon: "pill" as const }] : []),
              { id: "sharing-heading", label: "Sharing", icon: "shield" },
              { id: "pair-heading", label: "Devices", icon: "device" },
            ]}
          />
        )}
      </div>
    </>
  );
}
