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
import { BrandMark } from "../ui/brand-mark";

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
  // The household's own clock (India): a greeting for the time of day and today's date. Nothing about their wellbeing is implied.
  const hourIST = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  const hello = hourIST < 12 ? "Good morning!" : hourIST < 17 ? "Good afternoon!" : "Good evening!";
  const dateText = new Date().toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", month: "short", day: "numeric", year: "numeric" });
  const expires = overview.expiresAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      {!stage && <DemoStrip />}
      {!stage && <SosBanner />}
      <div className="fam" data-stage={stage ? "1" : undefined} data-view="today">
        {/* Household identity and the page map. On a phone this is the top of the page; from 1180 px it is a fixed sidebar. */}
        <aside className="fam-side" aria-label="Household">
          <p className="fam-brand"><BrandMark height={26} />AVoiceAway</p>
          {(
            <nav className="fam-nav" aria-label="On this page">
              <a href="#family-day"><Icon name="home" size={22} />Overview</a>
              <a href="#conversations-heading"><Icon name="chat" size={22} />Conversations</a>
              <a href="#meds-heading"><Icon name="pill" size={22} />Medication</a>
              <a href="#wellness-heading"><Icon name="heart" size={22} />Wellbeing</a>
              <a href="#alerts-heading"><Icon name="siren" size={22} />SOS &amp; Alerts</a>
              <a href="#pair-heading"><Icon name="settings" size={22} />Profile &amp; Settings</a>
            </nav>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="fam-vignette" src="/illustrations/bite/family-phone.webp" alt="" width={450} height={562} draggable={false} />
          {!stage && <p className="fam-you"><Icon name="heart" size={18} />Signed in as {user.displayName}, caregiver</p>}
        </aside>

        <div className="fam-main">
          <h1 className="sr-only fam-elder" data-testid="elder-name">{stage ? (unnamed ? "The family day" : `${overview.elderName}’s day`) : unnamed ? "Your family connection" : overview.elderName}</h1>
          {(
            <header className="fam-top">
              <div>
                <p className="fam-hello" data-testid="hello">{hello}</p>
                <p className="fam-hello-sub">Here&apos;s how {unnamed ? "your family member" : first} is doing today.</p>
              </div>
              <div className="fam-top-r">
                <span className="fam-date"><Icon name="calendar" size={20} />{dateText}</span>
                <span className="fam-avatar" aria-hidden="true">{(Array.from(user.displayName)[0] ?? "?").toUpperCase()}</span>
              </div>
            </header>
          )}
          {/* Alerts and medicine checks first (finale U3), then the day. */}
          <AlertsPanel />
          <div className="contents" data-pane="meds"><DraftsPanel drafts={drafts} elderName={overview.elderName} /></div>
          <CaregiverDashboard elderName={overview.elderName} unnamed={unnamed} paired={devices.some((d) => d.role === "elder" && !d.revokedAt)} setupDone={overview.setupDone} />

          {shared && <div className="contents" data-pane="settings"><CompletePanel contacts={contacts} elderName={overview.elderName} stage={stage} /></div>}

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
        {(
          <CaregiverTabs
            tabs={[
              { id: "family-day", label: "Overview", icon: "home" },
              { id: "conversations-heading", label: "Chats", icon: "chat" },
              { id: "meds-heading", label: "Medicine", icon: "pill" },
              { id: "wellness-heading", label: "Wellbeing", icon: "heart" },
              { id: "alerts-heading", label: "Alerts", icon: "siren" },
              { id: "pair-heading", label: "Settings", icon: "settings" },
            ]}
          />
        )}
      </div>
    </>
  );
}
