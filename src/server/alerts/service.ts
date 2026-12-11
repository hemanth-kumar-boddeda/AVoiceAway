import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { log } from "@/server/log";
import { getDb, schema, type Db } from "@/server/db";
import type { Tx } from "@/server/auth/sessions";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { hasActiveConsent } from "@/server/consent";
import { isPresenterHousehold } from "@/server/presenter";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { ProviderError } from "@/server/providers/types";
import { asLanguage, elderAlertLine, family } from "./messages";
import { E164, callTwiml, mapStatus, twimlToken, type Channel, type Telephony } from "./telephony";

/**
 * The alert state machine. Rules this file keeps:
 * - An alert is raised by the elder's own words or SOS button. It records that it was raised and what became of it, never
 *   that help is on the way.
 * - Every notification has one state: pending -> provider_accepted -> delivered -> acknowledged, or failed. A state moves
 *   forward only on evidence (a provider receipt, the caregiver's own device, a tap, a keypress). Never backwards.
 * - Nothing is "sent" unless the provider accepted it. No credentials, no phone number or a demo household means a recorded
 *   failure with the reason, never a pretend success.
 * - Acknowledged means a family member saw it. It is not proof that help is coming.
 */
export const POLICY = {
  /** First phone call to one caregiver if nobody has acknowledged. */
  // DEMO_CALL_AFTER_MS shortens the wait for a supervised recording only (minimum 3 s); unset, the product waits 2 minutes.
  callAfterMs: Math.max(3_000, Number(process.env.DEMO_CALL_AFTER_MS) || 2 * 60_000),
  /** Calls to every caregiver who has not answered. */
  allCallAfterMs: 5 * 60_000,
  /** After this with no acknowledgement the alert is recorded as unreached. */
  unreachedAfterMs: 10 * 60_000,
  maxAttempts: 3,
  backoffMs: [30_000, 60_000, 120_000],
  leaseMs: 60_000,
} as const;

type Delivery = (typeof schema.deliveryStateEnum.enumValues)[number];
const RANK: Record<Delivery, number> = { pending: 0, provider_accepted: 1, delivered: 2, acknowledged: 3, failed: -1, escalated: -1 };

export type Source = "spoken" | "sos_button";

async function caregivers(db: Db | Tx, householdId: string) {
  return db.select({ id: schema.users.id, name: schema.users.displayName, phone: schema.users.phone, language: schema.users.preferredLanguage }).from(schema.users).where(and(eq(schema.users.householdId, householdId), eq(schema.users.role, "caregiver"))).orderBy(asc(schema.users.createdAt));
}

/**
 * Why the phone may NOT ring for this household, or null if it may. Fails closed: real calls need ALL of
 *  - presenter access configured on this server (PRESENTER_TOKEN) and a household started by the authenticated presenter;
 *  - for a synthetic demo household, the owner's explicit TELEPHONY_ALLOW_SYNTHETIC=1 as well.
 * A public visitor's household can never ring a phone, whatever number its caregiver typed. In-app alerts are unaffected.
 */
export async function telephonyBlockReason(db: Db | Tx, householdId: string, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const [h] = await db.select({ demo: schema.households.isSyntheticDemo }).from(schema.households).where(eq(schema.households.id, householdId));
  if (!h) return "blocked_unknown_household";
  if (!(await isPresenterHousehold(householdId, db, env))) return "blocked_not_presenter_household";
  if (h.demo && env.TELEPHONY_ALLOW_SYNTHETIC !== "1") return "blocked_synthetic_household";
  return null;
}

export async function telephonyAllowed(db: Db | Tx, householdId: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  return (await telephonyBlockReason(db, householdId, env)) === null;
}

// ── raising an alert ─────────────────────────────────────────────────────────────────────────────────────────────
export type Raised = { alertId: string; duplicate: boolean; familyAlerted: boolean };

/**
 * Raises an alert and queues what will be sent. Queuing is NOT sending: rows start `pending` and the dispatcher sends them.
 * Two independent bases may notify the paired family: the routine sharing consent, OR (v6) the elder's own SOS button tap. The tap is an
 * explicit, informed, one-time emergency authorisation: it queues the first text and in-app notice only (no escalation calls, see
 * escalateDue), carries no care records, and never creates, restores or changes the routine consent. A spoken emergency still needs
 * the routine consent, because nothing told the elder who would hear. With neither, no one is notified (the alert is still recorded).
 */
export async function raiseAlert(args: { householdId: string; elderId: string; source: Source; urgentKind?: string | null; /** Speech was unclear: a possible emergency, labelled so to the family. */ uncertain?: boolean; turnId?: string | null; now?: Date; /** Run inside the caller's transaction (as a savepoint), so a failure here cannot undo what the caller stored. */ tx?: Tx }): Promise<Raised> {
  const db = getDb();
  const now = args.now ?? new Date();
  const consented = await hasActiveConsent(args.householdId);
  const mayNotify = consented || args.source === "sos_button";
  const body = async (tx: Tx) => {
    const [row] = await tx
      .insert(schema.alerts)
      .values({ householdId: args.householdId, elderId: args.elderId, source: args.source, urgentKind: args.urgentKind ?? null, uncertain: args.uncertain ?? false, turnId: args.turnId ?? null, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: schema.alerts.id });
    if (!row) {
      const [open] = await tx.select({ id: schema.alerts.id }).from(schema.alerts).where(and(eq(schema.alerts.elderId, args.elderId), inArray(schema.alerts.state, ["open", "escalated"]))).limit(1);
      // A clear emergency arriving after an uncertain one removes the "unclear" label. It is never added to a clear one.
      if (!args.uncertain) await tx.update(schema.alerts).set({ uncertain: false }).where(eq(schema.alerts.id, open!.id));
      // Truth from the outbox, not from consent: a retry reports what the first call really queued, and queues nothing new.
      const [queued] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.notifications).where(eq(schema.notifications.alertId, open!.id));
      return { alertId: open!.id, duplicate: true, familyAlerted: queued.n > 0 };
    }
    const people = mayNotify ? await caregivers(tx, args.householdId) : [];
    for (const c of people) {
      await tx.insert(schema.notifications).values({ householdId: args.householdId, alertId: row.id, recipientUserId: c.id, kind: "alert", channel: "in_app", level: 0, dedupeKey: `alert:${row.id}:${c.id}:in_app:0`, createdAt: now });
      if (c.phone) await tx.insert(schema.notifications).values({ householdId: args.householdId, alertId: row.id, recipientUserId: c.id, kind: "alert", channel: "sms", level: 0, dedupeKey: `alert:${row.id}:${c.id}:sms:0`, createdAt: now });
    }
    await appendCareEvent(tx, { householdId: args.householdId, actorUserId: args.elderId, type: "alert.raised", payload: { alertId: row.id, source: args.source, kind: args.urgentKind ?? null, uncertain: args.uncertain ?? false, familyAlerted: people.length > 0, basis: consented ? "sharing_consent" : mayNotify ? "sos_one_time" : "none" } });
    return { alertId: row.id, duplicate: false, familyAlerted: people.length > 0 };
  };
  return args.tx ? args.tx.transaction(body) : db.transaction(body);
}

/** Who an SOS tap tells, by name, so the elder can be shown it before they tap. Paired family accounts only; no numbers. */
export async function emergencyRecipients(householdId: string): Promise<string[]> {
  return (await caregivers(getDb(), householdId)).map((c) => c.name);
}

// ── sending ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Claimed = { id: string; alert_id: string | null; prompt_id: string | null; recipient_user_id: string; household_id: string; kind: string; channel: string; attempts: number };

/**
 * Moves one notification to a new state and records it in the household's feed, in one transaction. Sending runs outside the
 * request (and takes seconds with a provider), so the household can be deleted meanwhile (an expired demo household is removed
 * when a new one is made). Then the notification no longer exists: nothing is recorded, instead of a feed entry pointing at a
 * household that is gone (which the database refuses with a foreign-key error).
 */
async function setState(db: Db | Tx, id: string, householdId: string, to: Delivery, patch: { providerRef?: string; evidence?: string | null; lastError?: string | null; nextAttemptAt?: Date | null }): Promise<boolean> {
  const write = async (t: Db | Tx) => {
    const moved = await t.update(schema.notifications).set({ state: to, ...patch, updatedAt: new Date() }).where(and(eq(schema.notifications.id, id), eq(schema.notifications.householdId, householdId))).returning({ id: schema.notifications.id });
    if (!moved.length) return false;
    await appendCareEvent(t, { householdId, type: "notification.state", payload: { notificationId: id, state: to } });
    return true;
  };
  try {
    return "transaction" in db ? await (db as Db).transaction(write) : await write(db);
  } catch (err) {
    // The household was deleted between the update and the feed entry: the same outcome as finding no row.
    if ((err as { code?: string }).code === "23503") return false;
    throw err;
  }
}

/** The words a family member receives, from the same source for a text and for a call (the call fetches them again when answered). */
async function familyText(db: Db | Tx, n: { household_id: string; alert_id: string | null; prompt_id: string | null; kind: string }, language: ReturnType<typeof asLanguage>): Promise<string> {
  const [elder] = await db.select({ name: schema.users.displayName }).from(schema.users).where(and(eq(schema.users.householdId, n.household_id), eq(schema.users.role, "elder")));
  const name = elder?.name ?? "Your family member";
  if (n.kind === "alert") {
    const [a] = n.alert_id ? await db.select({ uncertain: schema.alerts.uncertain }).from(schema.alerts).where(eq(schema.alerts.id, n.alert_id)) : [];
    return (a?.uncertain ? family.alertUncertain : family.alert)(language, name);
  }
  const [p] = n.prompt_id ? await db.select({ kind: schema.proactivePrompts.kind, slot: schema.proactivePrompts.slot }).from(schema.proactivePrompts).where(eq(schema.proactivePrompts.id, n.prompt_id)) : [];
  return family.noResponse(language, name, p?.kind === "medicine_reminder" ? "medicine" : "checkin", p?.slot ?? undefined);
}

/**
 * The TwiML for an answered alert call, rebuilt from the database (nothing is trusted from the request but the id).
 * Null when the id is not a call notification. Words are the same as the text would carry; if the alert was handled
 * meanwhile the call says so instead of repeating the alert.
 */
export async function callTwimlFor(notificationId: string, baseUrl: string, authToken: string): Promise<string | null> {
  const db = getDb();
  const [n] = await db.select().from(schema.notifications).where(eq(schema.notifications.id, notificationId));
  if (!n || n.channel !== "call" || n.state === "failed") return null;
  // Fail closed: only a household that may still ring a phone gets call words.
  if (await telephonyBlockReason(db, n.householdId)) return null;
  const [who] = await db.select({ language: schema.users.preferredLanguage }).from(schema.users).where(and(eq(schema.users.id, n.recipientUserId), eq(schema.users.householdId, n.householdId)));
  const language = asLanguage(who?.language);
  const spoken = language === "hi-IN" ? "hi-IN" : "en-IN";
  if (n.alertId) {
    const [a] = await db.select({ state: schema.alerts.state }).from(schema.alerts).where(and(eq(schema.alerts.id, n.alertId), eq(schema.alerts.householdId, n.householdId)));
    if (!a || a.state === "acknowledged" || a.state === "closed") return `<Response><Say language="en-IN">This alert has already been handled. Thank you.</Say></Response>`;
  }
  const text = await familyText(db, { household_id: n.householdId, alert_id: n.alertId, prompt_id: n.promptId, kind: n.kind }, language);
  const t = twimlToken(authToken, n.id);
  // Telugu has no Twilio voice: the call plays Sarvam audio of the same words (fetched, token-protected, charged to the speech budget).
  const play = language === "te-IN" && process.env.SARVAM_API_KEY?.trim() ? `${baseUrl}/api/telephony/audio?n=${n.id}&t=${t}` : null;
  return callTwiml(text, spoken, `${baseUrl}/api/telephony/gather?n=${n.id}&t=${t}`, play);
}

const PRESS_ONE = { "te-IN": "చూశారని చెప్పడానికి ఒకటి నొక్కండి.", "hi-IN": "देखा है, यह बताने के लिए एक दबाइए।", "en-IN": "Press 1 to say you have seen this." } as const;

/** The words of the Telugu call clip: the family message plus the press-1 sentence, rebuilt from the database like the TwiML. Null when the call is not ours or already moot. */
export async function callAudioFor(notificationId: string): Promise<{ text: string; language: "te-IN" | "hi-IN" | "en-IN" } | null> {
  const db = getDb();
  const [n] = await db.select().from(schema.notifications).where(eq(schema.notifications.id, notificationId));
  if (!n || n.channel !== "call" || n.state === "failed") return null;
  // Only a household that may still ring a phone gets spoken audio (which is charged to the presenter reservation).
  if (await telephonyBlockReason(db, n.householdId)) return null;
  const [who] = await db.select({ language: schema.users.preferredLanguage }).from(schema.users).where(and(eq(schema.users.id, n.recipientUserId), eq(schema.users.householdId, n.householdId)));
  const language = asLanguage(who?.language);
  if (n.alertId) {
    const [a] = await db.select({ state: schema.alerts.state }).from(schema.alerts).where(and(eq(schema.alerts.id, n.alertId), eq(schema.alerts.householdId, n.householdId)));
    if (!a || a.state === "acknowledged" || a.state === "closed") return null;
  }
  const text = await familyText(db, { household_id: n.householdId, alert_id: n.alertId, prompt_id: n.promptId, kind: n.kind }, language);
  return { text: `${text} ${PRESS_ONE[language]}`, language };
}

/**
 * Numbers that may ring: only those the owner verified and listed in TELEPHONY_AUTHORIZED_NUMBERS (comma separated, E.164).
 * An empty or missing list means no number may ring (fail closed); a caregiver-typed number is never trusted on its own.
 */
export function authorizedNumbers(env: Record<string, string | undefined> = process.env): string[] {
  return (env.TELEPHONY_AUTHORIZED_NUMBERS ?? "").split(",").map((s) => s.trim()).filter((s) => E164.test(s));
}

export async function numberAuthorized(_db: Db | Tx, _householdId: string, phone: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  return authorizedNumbers(env).includes(phone);
}

/**
 * Sends everything that is due. A row is leased (its next attempt moved forward) before the provider is called, so two
 * instances never send the same row at once. Crash after sending but before saving means one more send after the lease
 * (at least once, never zero).
 */
export async function dispatchDue(telephony: Telephony, now = new Date(), env: Record<string, string | undefined> = process.env): Promise<{ sent: number; failed: number; retrying: number }> {
  const db = getDb();
  const claimed = (await db.execute(sql`
    update notifications set attempts = attempts + 1, next_attempt_at = ${new Date(now.getTime() + POLICY.leaseMs).toISOString()}::timestamptz, updated_at = ${now.toISOString()}::timestamptz
    where id in (select id from notifications where state = 'pending' and channel in ('sms','call') and (next_attempt_at is null or next_attempt_at <= ${now.toISOString()}::timestamptz) order by created_at limit 20 for update skip locked)
    returning id, alert_id, prompt_id, recipient_user_id, household_id, kind, channel, attempts`)) as unknown as Claimed[];
  const out = { sent: 0, failed: 0, retrying: 0 };
  for (const n of claimed) {
    const fail = async (why: string) => {
      await setState(db, n.id, n.household_id, "failed", { evidence: "not_sent", lastError: why, nextAttemptAt: null });
      out.failed++;
      log.warn("notification.not_sent", { channel: n.channel, reason: why, notificationId: n.id });
    };
    const [who] = await db.select({ name: schema.users.displayName, phone: schema.users.phone, language: schema.users.preferredLanguage }).from(schema.users).where(eq(schema.users.id, n.recipient_user_id));
    if (n.alert_id) {
      const [a] = await db.select({ state: schema.alerts.state }).from(schema.alerts).where(eq(schema.alerts.id, n.alert_id));
      if (!a || a.state === "acknowledged" || a.state === "closed") {
        await fail("stopped_alert_already_handled");
        continue;
      }
    }
    if (!who?.phone || !E164.test(who.phone)) { await fail("no_phone_number"); continue; }
    const blocked = await telephonyBlockReason(db, n.household_id, env);
    if (blocked) { await fail(blocked); continue; }
    if (n.channel === "call" || n.channel === "sms") if (!(await numberAuthorized(db, n.household_id, who.phone, env))) { await fail("number_not_authorized"); continue; }
    if (!telephony.configured) { await fail("provider_not_configured"); continue; }
    const language = asLanguage(who.language);
    const text = await familyText(db, n, language);
    // Only the provider call is inside the try: a database error after a successful send must not be mistaken for a provider
    // failure (that queued a second, duplicate send).
    let providerRef: string;
    try {
      ({ providerRef } = await telephony.send({ channel: n.channel as Channel, to: who.phone, text, spokenLanguage: language === "hi-IN" ? "hi-IN" : "en-IN", notificationId: n.id }));
    } catch (err) {
      const kind = err instanceof ProviderError ? err.kind : "unavailable";
      if (kind === "unavailable" || kind === "timeout") {
        if (n.attempts >= POLICY.maxAttempts) await fail(`provider_${kind}_after_${n.attempts}_attempts`);
        else {
          await db.update(schema.notifications).set({ lastError: `provider_${kind}`, nextAttemptAt: new Date(now.getTime() + POLICY.backoffMs[Math.min(n.attempts - 1, POLICY.backoffMs.length - 1)]), updatedAt: now }).where(eq(schema.notifications.id, n.id));
          out.retrying++;
        }
      } else await fail(`provider_${kind}`);
      continue;
    }
    log.info("notification.provider_accepted", { channel: n.channel, notificationId: n.id });
    await setState(db, n.id, n.household_id, "provider_accepted", { providerRef, evidence: telephony.receipts ? "provider_accepted: waiting for the provider's receipt" : "provider_accepted: no receipts configured, delivery cannot be confirmed", lastError: null, nextAttemptAt: null });
    out.sent++;
  }
  return out;
}

// ── evidence coming back ─────────────────────────────────────────────────────────────────────────────────────────
/** A signed provider receipt. Only moves a notification forward; a late "failed" never undoes a delivery. */
export async function applyProviderReceipt(notificationId: string, status: string, extra: { duration?: string } = {}): Promise<boolean> {
  const db = getDb();
  const [n] = await db.select().from(schema.notifications).where(eq(schema.notifications.id, notificationId));
  if (!n || (n.channel !== "sms" && n.channel !== "call")) return false;
  const update = mapStatus(n.channel, status, extra);
  if (!update) return false;
  // The rule is applied INSIDE the UPDATE, not on the row read above: two receipts arriving together (Twilio's "sent" and
  // "delivered") must never let the older one overwrite the newer after both read "pending".
  const allowedFrom = (Object.keys(RANK) as Delivery[]).filter((s) => !(update.state === "failed" ? RANK[s] >= RANK.delivered || s === "failed" : RANK[update.state] <= RANK[s]));
  const moved = await db.update(schema.notifications).set({ state: update.state, evidence: update.evidence, lastError: update.error ?? null, nextAttemptAt: null, updatedAt: new Date() }).where(and(eq(schema.notifications.id, n.id), inArray(schema.notifications.state, allowedFrom))).returning({ id: schema.notifications.id });
  if (!moved.length) return false;
  await appendCareEvent(db, { householdId: n.householdId, type: "notification.state", payload: { notificationId: n.id, state: update.state } });
  return true;
}

/** The caregiver's own screen drew the alert: the only evidence that an in-app notification was delivered. */
export async function recordReceipt(actor: SessionUser, alertId: string): Promise<void> {
  requireRole(actor, "caregiver");
  const db = getDb();
  const n = schema.notifications;
  const rows = await db.update(n).set({ state: "delivered", evidence: "client_receipt: the caregiver's screen showed it", updatedAt: new Date() }).where(and(eq(n.alertId, alertId), eq(n.recipientUserId, actor.userId), eq(n.householdId, actor.householdId), eq(n.channel, "in_app"), inArray(n.state, ["pending", "provider_accepted"]))).returning({ id: n.id });
  if (rows.length) await appendCareEvent(db, { householdId: actor.householdId, actorUserId: actor.userId, type: "notification.state", payload: { notificationId: rows[0].id, state: "delivered" } });
}

async function acknowledge(tx: Tx, alertId: string, householdId: string, userId: string, evidence: string) {
  const [a] = await tx.update(schema.alerts).set({ state: "acknowledged", acknowledgedBy: userId, acknowledgedAt: new Date() }).where(and(eq(schema.alerts.id, alertId), eq(schema.alerts.householdId, householdId), inArray(schema.alerts.state, ["open", "escalated"]))).returning({ id: schema.alerts.id });
  if (!a) return false;
  const n = schema.notifications;
  await tx.update(n).set({ state: "acknowledged", evidence, updatedAt: new Date() }).where(and(eq(n.alertId, alertId), eq(n.recipientUserId, userId), eq(n.channel, "in_app")));
  // Anything still waiting to be sent or retried is stopped, and says so.
  await tx.update(n).set({ state: "failed", evidence: "not_sent", lastError: "stopped_alert_already_handled", nextAttemptAt: null, updatedAt: new Date() }).where(and(eq(n.alertId, alertId), eq(n.state, "pending"), inArray(n.channel, ["sms", "call"])));
  await appendCareEvent(tx, { householdId, actorUserId: userId, type: "alert.acknowledged", payload: { alertId, by: evidence } });
  return true;
}

/** A caregiver in the household says "I have seen this". */
export async function acknowledgeAlert(actor: SessionUser, alertId: string): Promise<{ acknowledged: boolean }> {
  requireRole(actor, "caregiver");
  const db = getDb();
  const [a] = await db.select({ id: schema.alerts.id, state: schema.alerts.state }).from(schema.alerts).where(and(eq(schema.alerts.id, alertId), eq(schema.alerts.householdId, actor.householdId)));
  // Only an alert the family was actually notified about can be acknowledged by them (v6).
  const [sentTo] = a ? await db.select({ id: schema.notifications.id }).from(schema.notifications).where(and(eq(schema.notifications.alertId, alertId), eq(schema.notifications.householdId, actor.householdId))).limit(1) : [];
  if (!a || !sentTo) throw new AppError(404, "not_found", "Alert not found.");
  const done = await db.transaction((tx) => acknowledge(tx, alertId, actor.householdId, actor.userId, "recipient_tap: pressed Acknowledge in the app"));
  return { acknowledged: done || a.state === "acknowledged" };
}

/** Someone pressed 1 on the call. Acknowledges on behalf of that caregiver, with the provider-signed request as evidence. */
export async function acknowledgeByKeypress(notificationId: string): Promise<boolean> {
  const db = getDb();
  const [n] = await db.select().from(schema.notifications).where(eq(schema.notifications.id, notificationId));
  if (!n?.alertId || n.channel !== "call") return false;
  const ok = await db.transaction((tx) => acknowledge(tx, n.alertId!, n.householdId, n.recipientUserId, "keypress: pressed 1 during the call"));
  if (ok) await db.update(schema.notifications).set({ state: "acknowledged", evidence: "keypress: pressed 1 during the call", updatedAt: new Date() }).where(eq(schema.notifications.id, n.id));
  return ok;
}

/** The elder says it was a false alarm. The alert closes; messages already sent cannot be taken back, and the family still sees that it was raised. */
export async function closeAlertByElder(actor: SessionUser, alertId: string): Promise<void> {
  requireRole(actor, "elder");
  const db = getDb();
  const rows = await db.update(schema.alerts).set({ state: "closed", closedAt: new Date() }).where(and(eq(schema.alerts.id, alertId), eq(schema.alerts.elderId, actor.userId), inArray(schema.alerts.state, ["open", "escalated"]))).returning({ id: schema.alerts.id });
  if (!rows.length) throw new AppError(404, "not_found", "No open alert.");
  const n = schema.notifications;
  await db.update(n).set({ state: "failed", evidence: "not_sent", lastError: "stopped_elder_closed_alert", nextAttemptAt: null, updatedAt: new Date() }).where(and(eq(n.alertId, alertId), eq(n.state, "pending"), inArray(n.channel, ["sms", "call"])));
  await appendCareEvent(db, { householdId: actor.householdId, actorUserId: actor.userId, type: "alert.closed_by_elder", payload: { alertId } });
}

// ── escalation ───────────────────────────────────────────────────────────────────────────────────────────────────
/** Moves unacknowledged alerts up the ladder. Safe to run on every tick and from several instances: rows are keyed so each step happens once. */
export async function escalateDue(now = new Date()): Promise<{ escalated: number; unreached: number }> {
  const db = getDb();
  const open = await db.select().from(schema.alerts).where(inArray(schema.alerts.state, ["open", "escalated"]));
  const out = { escalated: 0, unreached: 0 };
  for (const a of open) {
    const age = now.getTime() - a.createdAt.getTime();
    if (age < POLICY.callAfterMs) continue;
    const people = (await hasActiveConsent(a.householdId)) ? (await caregivers(db, a.householdId)).filter((c) => c.phone) : [];
    const calls = async (list: typeof people, level: number) => {
      for (const c of list) {
        const rows = await db.insert(schema.notifications).values({ householdId: a.householdId, alertId: a.id, recipientUserId: c.id, kind: "alert", channel: "call", level, dedupeKey: `alert:${a.id}:${c.id}:call:${level}`, createdAt: now }).onConflictDoNothing().returning({ id: schema.notifications.id });
        if (rows.length) out.escalated++;
      }
    };
    await db.transaction(async (tx) => {
      if (a.state === "open") {
        await tx.update(schema.alerts).set({ state: "escalated", escalatedAt: now }).where(and(eq(schema.alerts.id, a.id), eq(schema.alerts.state, "open")));
        await appendCareEvent(tx, { householdId: a.householdId, type: "alert.escalated", payload: { alertId: a.id, level: 1 } });
      }
    });
    await calls(people.slice(0, 1), 1);
    if (age >= POLICY.allCallAfterMs) {
      // Everyone whose call did not get through, plus those not yet called.
      const done = await db.select({ who: schema.notifications.recipientUserId }).from(schema.notifications).where(and(eq(schema.notifications.alertId, a.id), eq(schema.notifications.channel, "call"), inArray(schema.notifications.state, ["delivered", "acknowledged"])));
      const reached = new Set(done.map((d) => d.who));
      await calls(people.filter((c) => !reached.has(c.id)), 2);
    }
    if (age >= POLICY.unreachedAfterMs) {
      const [seen] = await db.select({ id: schema.careEvents.id }).from(schema.careEvents).where(and(eq(schema.careEvents.householdId, a.householdId), eq(schema.careEvents.type, "alert.unreached"), sql`${schema.careEvents.payload}->>'alertId' = ${a.id}`)).limit(1);
      if (!seen) {
        await appendCareEvent(db, { householdId: a.householdId, type: "alert.unreached", payload: { alertId: a.id } });
        out.unreached++;
      }
    }
  }
  return out;
}

// ── what screens read ────────────────────────────────────────────────────────────────────────────────────────────
export type DeliveryView = { id: string; recipient: string; channel: string; level: number; state: Delivery; evidence: string | null; error: string | null; attempts: number };
export type AlertView = {
  id: string;
  source: string;
  urgentKind: string | null;
  uncertain: boolean;
  state: "open" | "acknowledged" | "escalated" | "closed";
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  unreached: boolean;
  deliveries: DeliveryView[];
};

/** Recent alerts for the household's caregivers, with the true state of every delivery. */
export async function caregiverAlerts(actor: SessionUser, now = new Date()): Promise<AlertView[]> {
  requireRole(actor, "caregiver");
  const db = getDb();
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const rows = await db.select().from(schema.alerts).where(and(eq(schema.alerts.householdId, actor.householdId), gt(schema.alerts.createdAt, since))).orderBy(desc(schema.alerts.createdAt)).limit(10);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const names = new Map((await db.select({ id: schema.users.id, name: schema.users.displayName }).from(schema.users).where(eq(schema.users.householdId, actor.householdId))).map((u) => [u.id, u.name]));
  const notes = await db.select().from(schema.notifications).where(and(eq(schema.notifications.householdId, actor.householdId), inArray(schema.notifications.alertId, ids))).orderBy(asc(schema.notifications.createdAt));
  const unreached = await db.select({ alertId: sql<string>`${schema.careEvents.payload}->>'alertId'` }).from(schema.careEvents).where(and(eq(schema.careEvents.householdId, actor.householdId), eq(schema.careEvents.type, "alert.unreached")));
  const lost = new Set(unreached.map((u) => u.alertId));
  // An alert that queued no notification (spoken, with sharing off, or no family paired) is not listed: nobody was authorised to be told.
  // An SOS tap authorises its own one-time notice, so it is listed. An alert that WAS sent stays listed after sharing is withdrawn.
  const told = new Set(notes.map((n) => n.alertId));
  return rows.filter((a) => told.has(a.id)).map((a) => ({
    id: a.id,
    source: a.source,
    urgentKind: a.urgentKind,
    uncertain: a.uncertain,
    state: a.state,
    createdAt: a.createdAt.toISOString(),
    acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
    acknowledgedBy: a.acknowledgedBy ? (names.get(a.acknowledgedBy) ?? null) : null,
    unreached: lost.has(a.id) && a.state !== "acknowledged",
    deliveries: notes.filter((n) => n.alertId === a.id).map((n) => ({ id: n.id, recipient: names.get(n.recipientUserId) ?? "Family member", channel: n.channel, level: n.level, state: n.state, evidence: n.evidence, error: n.lastError, attempts: n.attempts })),
  }));
}

/** What the elder is told about their own alert: the real state, in their language, never a promise. */
export async function elderAlertStatus(actor: SessionUser, language: string, now = new Date()) {
  requireRole(actor, "elder");
  const db = getDb();
  const [a] = await db.select().from(schema.alerts).where(and(eq(schema.alerts.elderId, actor.userId), gt(schema.alerts.createdAt, new Date(now.getTime() - 6 * 3_600_000)), inArray(schema.alerts.state, ["open", "escalated", "acknowledged"]))).orderBy(desc(schema.alerts.createdAt)).limit(1);
  if (!a) return null;
  const notes = await db.select({ state: schema.notifications.state, channel: schema.notifications.channel }).from(schema.notifications).where(eq(schema.notifications.alertId, a.id));
  const live = notes.filter((n) => n.state !== "failed");
  // "I'm trying more people" is only true while a text or call to a family phone is still alive. If every phone row failed
  // (provider not configured, no number), the elder must not be told more people are being tried.
  const stillTryingPhones = notes.some((n) => n.channel !== "in_app" && n.state !== "failed");
  const view = { state: (a.state === "escalated" && !stillTryingPhones ? "open" : a.state) as typeof a.state, acknowledged: a.state === "acknowledged", reached: (live.some((n) => n.state === "delivered" || n.state === "acknowledged") ? "delivered" : live.length ? "app_or_phone_sent" : "none") as "none" | "app_or_phone_sent" | "delivered", noFamilyAlerted: live.length === 0 && a.state !== "acknowledged" };
  return { id: a.id, state: a.state, createdAt: a.createdAt.toISOString(), text: elderAlertLine(asLanguage(language), view), language: asLanguage(language), call112: true };
}
