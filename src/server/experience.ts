import { and, asc, desc, eq, gt } from "drizzle-orm";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { requireRole, resolveSession, type SessionUser } from "@/server/auth/sessions";
import { hasActiveConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold, UNSET_ELDER_NAME } from "@/server/demo";
import { markPresenterHousehold, presenterConfigured } from "@/server/presenter";

/**
 * Data for the "Care Intelligence" panel of /experience. It is a projection of what REALLY happened in the elder's own household
 * (care events, the stored profile, drafts, memories, alerts), read with the ELDER's session. It never carries the words that were
 * spoken, model reasoning, credentials or anything about another household, and a caregiver session cannot read it.
 */
export const STAGES = ["listen", "understand", "confirm", "record", "connect", "respond"] as const;
export type Stage = (typeof STAGES)[number];
export type FeedItem = { id: number; at: string; stage: Stage; title: string; detail?: string; tone: "info" | "ok" | "wait" | "alert" };

const LANGUAGE: Record<string, string> = { "te-IN": "Telugu", "hi-IN": "Hindi", "en-IN": "English" };
const str = (v: unknown) => (typeof v === "string" ? v : null);

type Row = { id: number; type: string; createdAt: Date; payload: unknown };

/** One stored event becomes zero or more plain-language items; an event nobody needs to see maps to none. */
export function describeEvent(r: Row): FeedItem[] {
  const p = (r.payload ?? {}) as Record<string, unknown>;
  const at = r.createdAt.toISOString();
  const item = (stage: Stage, title: string, tone: FeedItem["tone"] = "info", detail?: string): FeedItem => ({ id: r.id, at, stage, title, tone, ...(detail ? { detail } : {}) });
  switch (r.type) {
    case "voice.turn": {
      const out: FeedItem[] = [item("listen", "Speech received"), item("understand", `Language understood: ${LANGUAGE[str(p.language) ?? ""] ?? "unknown"}`)];
      const step = str(p.step);
      const next = str(p.next);
      if (step === "name_confirm" && next === "age") out.push(item("record", "Name confirmed by the elder", "ok"));
      if (p.urgent === true) out.push(item("understand", "Emergency words heard", "alert"));
      else if (p.outcome === "confirmation_needed" || (p.what === "onboarding" && next?.endsWith("_confirm"))) out.push(item("confirm", "Waiting for the elder to confirm", "wait"));
      else if (step?.endsWith("_confirm")) out.push(item("confirm", "Elder's answer heard", "ok"));
      if (p.outcome === "recorded" || p.outcome === "changed") out.push(item("record", p.what === "onboarding" ? "Setup completed" : p.what === "settings" ? "Preference changed" : "Recorded", "ok"));
      out.push(item("respond", "Reply prepared", "info"));
      return out;
    }
    case "memory.saved":
      return [item("record", "Remembered, with permission", "ok", str(p.kind) ? `Kind: ${str(p.kind)}` : undefined)];
    case "medication.draft_created":
      return [item("record", "Medicine draft created (unverified, no reminders yet)", "ok"), item("connect", "Caregiver verification required", "wait")];
    case "memory.deleted":
      return [item("record", "Forgotten at the elder's request", "ok")];
    case "consent.granted":
      return [item("record", "Sharing consent granted by the elder", "ok"), item("connect", "Family can now see shared information", "ok")];
    case "consent.revoked":
      return [item("connect", "Sharing stopped by the elder", "wait")];
    case "medication.draft_confirmed":
    case "medication.added_by_caregiver":
      return [item("connect", "Caregiver verified a medicine against the prescription", "ok"), item("record", "Medicine schedule created", "ok")];
    case "medication.draft_dismissed":
      return [item("connect", "Caregiver dismissed a medicine note", "info")];
    case "care.medication_reported":
      return [item("record", "Medicine report recorded (self-reported, not verified)", "ok")];
    case "care.medication_changed":
      return [item("record", "Correction recorded", "ok")];
    case "care.wellness_noted":
      return [item("record", "Wellbeing note recorded", "ok")];
    case "alert.raised":
      return [item("connect", p.familyAlerted === false ? "Alert requested (no family reachable)" : "Alert requested for the family", "alert")];
    case "notification.state":
      return [item("connect", `Family notification: ${str(p.state) ?? "updated"}`, p.state === "failed" ? "alert" : "info")];
    case "alert.acknowledged":
      return [item("connect", "Family acknowledged the alert (this is not proof help has arrived)", "ok")];
    case "alert.escalated":
      return [item("connect", "Alert escalated to the next caregiver", "alert")];
    case "alert.unreached":
      return [item("connect", "No caregiver could be reached", "alert")];
    case "alert.closed_by_elder":
      return [item("respond", "Elder closed the alert", "info")];
    case "contact.added":
      return [item("connect", "Family contact saved (reference only, not called automatically)", "info")];
    case "device.paired":
      return [item("connect", "A device was paired", "info")];
    default:
      return [];
  }
}

export async function experienceFeed(actor: SessionUser, afterId: number) {
  requireRole(actor, "elder");
  const db = getDb();
  const e = schema.careEvents;
  const rows = await db.select({ id: e.id, type: e.type, createdAt: e.createdAt, payload: e.payload }).from(e).where(and(eq(e.householdId, actor.householdId), gt(e.id, afterId))).orderBy(asc(e.id)).limit(300);
  const [elder] = await db.select().from(schema.users).where(eq(schema.users.id, actor.userId)).limit(1);
  const state = elder.voiceOnboarding as { step?: string } | null;
  const memories = await db.select({ kind: schema.elderMemories.kind, label: schema.elderMemories.label, value: schema.elderMemories.value }).from(schema.elderMemories).where(eq(schema.elderMemories.elderId, actor.userId));
  const drafts = await db.select({ heardName: schema.medicationDrafts.heardName, heardSlots: schema.medicationDrafts.heardSlots, status: schema.medicationDrafts.status }).from(schema.medicationDrafts).where(eq(schema.medicationDrafts.elderId, actor.userId));
  const medicines = await db.select({ name: schema.medications.name, doseText: schema.medications.doseText }).from(schema.medications).where(and(eq(schema.medications.elderId, actor.userId), eq(schema.medications.active, true)));
  const [alert] = await db.select({ state: schema.alerts.state, acknowledgedAt: schema.alerts.acknowledgedAt }).from(schema.alerts).where(eq(schema.alerts.elderId, actor.userId)).orderBy(desc(schema.alerts.createdAt)).limit(1);
  return {
    items: rows.flatMap(describeEvent),
    lastId: rows.length ? rows[rows.length - 1].id : afterId,
    profile: {
      // Only a name she said herself counts as confirmed by her; a name typed by the family while pairing is not shown here.
      name: elder.preferredName ?? (elder.voiceOnboarding || elder.displayName === UNSET_ELDER_NAME ? null : elder.displayName),
      age: elder.ageYears,
      language: LANGUAGE[elder.preferredLanguage] ?? null,
      voice: elder.companionVoice,
      address: elder.companionAddress,
      onboarded: Boolean(elder.onboardedAt),
      step: state?.step ?? null,
    },
    memories,
    drafts,
    medicines,
    sharing: await hasActiveConsent(actor.householdId),
    alert: alert ? { state: alert.state, acknowledged: Boolean(alert.acknowledgedAt) } : null,
  };
}

/** Presenter start: a fresh, empty synthetic household with a caregiver session and an elder session (two separate sessions). */
export async function startExperience(label: string, opts: { presenter?: boolean } = {}) {
  const { caregiverToken, code } = await startPairing(label, opts);
  return { caregiverToken, elderToken: await finishPairing(code, label) };
}

/** First half, shown on the family side: a fresh synthetic household and a one-time code for the elder's phone. */
export async function startPairing(label: string, opts: { presenter?: boolean } = {}) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: `${label} (family panel)`, kind: "fresh", withMedicines: true });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  // Only a household started by the authenticated presenter (the route verified the presenter cookie) is marked for real calls,
  // and only then is its family phone the owner's verified demonstration number. A public visitor's household never gets a number.
  if (opts.presenter && presenterConfigured()) {
    await markPresenterHousehold(caregiver.householdId);
    const authorized = (process.env.TELEPHONY_AUTHORIZED_NUMBERS ?? "").split(",")[0]?.trim();
    if (authorized) await getDb().update(schema.users).set({ phone: authorized }).where(eq(schema.users.id, caregiver.userId));
  }
  return { caregiverToken: demo.token, code };
}

/** Second half, on the elder's phone: enter the code, and optionally the name the family typed. Returns the elder session token. */
export async function finishPairing(code: string, label: string, displayName?: string) {
  const elder = await redeemInvite({ code, deviceLabel: `${label} (elder panel)` });
  // The elder user already exists (unnamed); a name typed by the family is stored on it. There is no setup script: she just talks.
  const name = displayName?.trim().slice(0, 60);
  const elderUser = name ? await resolveSession(elder.token) : null;
  if (elderUser) await getDb().update(schema.users).set({ displayName: name }).where(eq(schema.users.id, elderUser.userId));
  return elder.token;
}
