import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  date,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum("user_role", ["elder", "caregiver"]);
export const slotEnum = pgEnum("medication_slot", ["morning", "afternoon", "evening", "night"]);
// Only what the elder SAID. There is deliberately no "verified"/"ingested" value.
export const reportStatusEnum = pgEnum("medication_report_status", ["taken", "not_taken"]);
export const reportSourceEnum = pgEnum("medication_report_source", ["elder_voice", "elder_tap"]);
export const wellnessKindEnum = pgEnum("wellness_kind", ["symptom", "mood", "meal", "sleep", "activity"]);
export const turnRoleEnum = pgEnum("turn_role", ["elder", "assistant"]);
// Delivery states are fixed (docs/architecture.md): delivered only with evidence, acknowledged only by a person.
export const deliveryStateEnum = pgEnum("delivery_state", ["pending", "provider_accepted", "delivered", "acknowledged", "failed", "escalated"]);
export const alertStateEnum = pgEnum("alert_state", ["open", "acknowledged", "escalated", "closed"]);
export const pendingStateEnum = pgEnum("pending_care_state", ["pending", "confirmed", "declined", "expired"]);

export const households = pgTable("households", {
  id: id(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  // Synthetic demo households are isolated and expire; real households have expires_at = null.
  isSyntheticDemo: boolean("is_synthetic_demo").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  // Set only when a household is started by the authenticated presenter (server/presenter.ts). Real phone calls require it.
  presenterAuthorizedAt: timestamp("presenter_authorized_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    householdId: uuid("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    displayName: text("display_name").notNull(),
    preferredLanguage: text("preferred_language").notNull().default("te-IN"),
    // The elder's choice of how AVoiceAway sounds (female|male) and how it speaks (friend|family). Only meaningful for the elder.
    companionVoice: text("companion_voice").notNull().default("female"),
    companionStyle: text("companion_style").notNull().default("friend"),
    // How AVoiceAway addresses the elder: respectful (name and గారు / जी), or affectionate (అమ్మా / నాన్నగారు). The elder's own choice.
    companionAddress: text("companion_address").notNull().default("respectful"),
    /** How fast replies are spoken: slow, normal or fast. Chosen by the elder, by voice or in settings. */
    speechPace: text("speech_pace").notNull().default("normal"),
    // When the elder finished (or skipped) the first-run setup. Null = not yet; the home screen offers it, never forces it.
    onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
    /** What the elder asked to be called, said aloud during setup. Used for greetings only; the caregiver-set display name is untouched. */
    preferredName: text("preferred_name"),
    /** Only if the elder chose to say it. Private to the elder: never shown to caregivers, never sent to the model. */
    ageYears: integer("age_years"),
    /** Where the spoken setup conversation has got to (null when not started or finished): { step, draft }. */
    voiceOnboarding: jsonb("voice_onboarding"),
    // Language of the elder screen's own words. null = English until the elder chooses; separate from the spoken language.
    uiLanguage: text("ui_language"),
    // A caregiver's own phone number (E.164), entered by that caregiver. Used only for emergency SMS and call attempts.
    phone: text("phone"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("users_household_id_id_uq").on(t.householdId, t.id),
    // Exactly one elder per household in this prototype.
    uniqueIndex("users_one_elder_per_household_uq").on(t.householdId).where(sql`${t.role} = 'elder'`),
  ],
);

export const deviceSessions = pgTable(
  "device_sessions",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    deviceLabel: text("device_label").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.userId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
  ],
);

export const invites = pgTable(
  "invites",
  {
    id: id(),
    householdId: uuid("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    codeHash: text("code_hash").notNull().unique(),
    createdBy: uuid("created_by").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedBySession: uuid("used_by_session"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.createdBy], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
  ],
);

export const consents = pgTable(
  "consents",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    kind: text("kind").notNull(),
    textVersion: text("text_version").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    // At most one active consent of a kind per elder.
    uniqueIndex("consents_one_active_uq").on(t.elderId, t.kind).where(sql`${t.revokedAt} is null`),
  ],
);

export const medications = pgTable(
  "medications",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    name: text("name").notNull(),
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    // Display only. No AI tool or rule ever writes this column.
    doseText: text("dose_text").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    unique("medications_household_id_id_uq").on(t.householdId, t.id),
  ],
);

export const medicationSlots = pgTable(
  "medication_slots",
  {
    id: id(),
    medicationId: uuid("medication_id").notNull().references(() => medications.id, { onDelete: "cascade" }),
    slot: slotEnum("slot").notNull(),
    dueTime: time("due_time").notNull(),
  },
  (t) => [unique("medication_slots_med_slot_uq").on(t.medicationId, t.slot)],
);

export const conversationTurns = pgTable(
  "conversation_turns",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    role: turnRoleEnum("role").notNull(),
    text: text("text").notNull(),
    language: text("language"),
    // How an AVoiceAway reply should sound (mode: listen|continue|ask|comfort, emotion: neutral|warm|joy|amused|soft|calm). Null for elder turns.
    mode: text("mode"),
    emotion: text("emotion"),
    // Client-generated per utterance; scoped to the elder, not global.
    idempotencyKey: text("idempotency_key"),
    latencyMs: jsonb("latency_ms"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    uniqueIndex("turns_elder_idempotency_uq").on(t.elderId, t.role, t.idempotencyKey).where(sql`${t.idempotencyKey} is not null`),
  ],
);

export const medicationReports = pgTable(
  "medication_reports",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    medicationId: uuid("medication_id").notNull(),
    slot: slotEnum("slot").notNull(),
    localDate: date("local_date").notNull(),
    status: reportStatusEnum("status").notNull(),
    source: reportSourceEnum("source").notNull(),
    reportedAt: timestamp("reported_at", { withTimezone: true }).notNull().defaultNow(),
    turnId: uuid("turn_id").references(() => conversationTurns.id, { onDelete: "set null" }),
    excerpt: text("excerpt"),
    supersededBy: uuid("superseded_by"),
    // Caregiver has SEEN the report. Not proof of ingestion.
    caregiverSeenAt: timestamp("caregiver_seen_at", { withTimezone: true }),
    caregiverSeenBy: uuid("caregiver_seen_by"),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.householdId, t.medicationId], foreignColumns: [medications.householdId, medications.id] }).onDelete("cascade"),
    uniqueIndex("med_reports_one_active_uq")
      .on(t.elderId, t.medicationId, t.localDate, t.slot)
      .where(sql`${t.supersededBy} is null`),
  ],
);

export const wellnessEvents = pgTable(
  "wellness_events",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    kind: wellnessKindEnum("kind").notNull(),
    label: text("label").notNull(),
    elderWords: text("elder_words").notNull(),
    localDate: date("local_date").notNull(),
    turnId: uuid("turn_id").references(() => conversationTurns.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    // One event per kind+label per turn: retries of the same utterance cannot duplicate it.
    uniqueIndex("wellness_turn_kind_label_uq").on(t.turnId, t.kind, t.label).where(sql`${t.turnId} is not null`),
  ],
);

// What the elder asked AVoiceAway to remember (family names, preferred name, language, upcoming visits, everyday routines),
// each confirmed aloud first. Never medical details and never raw conversation. Private to the elder: caregivers do not see it.
export const elderMemories = pgTable(
  "elder_memories",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    kind: text("kind").notNull(), // family | preferred_name | language | visit | routine | interest
    label: text("label").notNull(), // "daughter", "Sunday visit", "morning walk"
    value: text("value").notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    uniqueIndex("memories_elder_kind_label_uq").on(t.elderId, t.kind, t.label),
  ],
);

// A medicine the elder NAMED aloud during setup. It is only a note of what they said: it has no dose, creates no reminder and is not
// on their medicine list until a caregiver checks it against the prescription and confirms it. Self-reported, never verified by us.
export const medicationDrafts = pgTable(
  "medication_drafts",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    heardName: text("heard_name").notNull(),
    heardSlots: text("heard_slots").array().notNull().default(sql`'{}'::text[]`), // morning/afternoon/evening/night, as said
    status: text("status").notNull().default("draft"), // draft | confirmed | dismissed
    resolvedBy: uuid("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade")],
);

// A family or emergency contact a CAREGIVER typed in for the elder (the elder cannot type numbers by voice reliably). Household-scoped,
// E.164 number, added only while the elder's sharing consent is active. Stored for the family's reference: nothing here is dialled or
// texted by the app unless an alert flow says so explicitly.
export const familyContacts = pgTable(
  "family_contacts",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    name: text("name").notNull(),
    relation: text("relation"),
    phone: text("phone").notNull(),
    isEmergency: boolean("is_emergency").notNull().default(false),
    addedBy: uuid("added_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"), uniqueIndex("family_contacts_elder_phone_uq").on(t.elderId, t.phone)],
);

// A care action AVoiceAway has PROPOSED and the elder has not yet confirmed. Nothing here is a care record: a medication
// report exists only after the elder says yes. At most one open proposal per elder; it expires on its own.
export const pendingCareActions = pgTable(
  "pending_care_actions",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    state: pendingStateEnum("state").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    uniqueIndex("pending_one_open_uq").on(t.elderId).where(sql`${t.state} = 'pending'`),
  ],
);

// Append-only feed polled by clients for sync, and the audit trail.
export const careEvents = pgTable(
  "care_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    householdId: uuid("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    actorUserId: uuid("actor_user_id"),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [index("care_events_household_id_idx").on(t.householdId, t.id)],
);

// Where each caregiver last looked in the care feed, so "new since you last looked" survives restarts and other devices.
// Phase 5 builds notifications and acknowledgements on the same feed (see docs/architecture.md).
export const eventCursors = pgTable(
  "event_cursors",
  {
    userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    lastSeenEventId: bigint("last_seen_event_id", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

// Fixed-window counters, stored in Postgres so limits hold across serverless instances.
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

// An emergency raised by the elder's own words or the SOS button. It records what was raised and what became of it,
// never that help is on the way. At most one open alert per elder, so a repeated cry for help does not spam the family.
export const alerts = pgTable(
  "alerts",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    source: text("source").notNull(), // "spoken" | "sos_button"
    urgentKind: text("urgent_kind"), // chest, breathing, ... only the category, never the words
    /** True when the words were not clearly an emergency (for example a garbled Telugu word) but could be one. Family is told so. */
    uncertain: boolean("uncertain").notNull().default(false),
    turnId: uuid("turn_id").references(() => conversationTurns.id, { onDelete: "set null" }),
    state: alertStateEnum("state").notNull().default("open"),
    acknowledgedBy: uuid("acknowledged_by"),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    escalatedAt: timestamp("escalated_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    uniqueIndex("alerts_one_open_uq").on(t.elderId).where(sql`${t.state} in ('open','escalated')`),
  ],
);

// What AVoiceAway proactively says to the elder: a reminder for a scheduled medicine time, or a daily wellness check-in.
// Created by the scheduler; "shown" means the elder's device fetched it, "answered" means a medicine report or a reply followed.
export const proactivePrompts = pgTable(
  "proactive_prompts",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    elderId: uuid("elder_id").notNull(),
    kind: text("kind").notNull(), // "medicine_reminder" | "wellness_checkin"
    medicationId: uuid("medication_id"),
    slot: slotEnum("slot"),
    localDate: date("local_date").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    // The sentence AVoiceAway says, stored as an assistant turn so it can be spoken and the conversation continues from it.
    turnId: uuid("turn_id").references(() => conversationTurns.id, { onDelete: "set null" }),
    state: text("state").notNull().default("scheduled"), // scheduled | shown | answered | unanswered
    shownAt: timestamp("shown_at", { withTimezone: true }),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    unansweredAt: timestamp("unanswered_at", { withTimezone: true }),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.elderId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    uniqueIndex("prompts_dedupe_uq").on(t.dedupeKey),
    index("prompts_elder_state_idx").on(t.elderId, t.state, t.dueAt),
  ],
);

// One row per (alert or prompt) x recipient x channel: the outbox. `state` only moves forward on evidence.
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    householdId: uuid("household_id").notNull(),
    alertId: uuid("alert_id").references(() => alerts.id, { onDelete: "cascade" }),
    promptId: uuid("prompt_id").references(() => proactivePrompts.id, { onDelete: "cascade" }),
    recipientUserId: uuid("recipient_user_id").notNull(),
    kind: text("kind").notNull(), // "alert" | "no_response"
    channel: text("channel").notNull(), // "in_app" | "sms" | "call"
    level: integer("level").notNull().default(0), // escalation step that created it
    state: deliveryStateEnum("state").notNull().default("pending"),
    providerRef: text("provider_ref"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastError: text("last_error"),
    // What proves the state: "provider_receipt", "client_receipt", "recipient_tap", "keypress", or why it failed.
    evidence: text("evidence"),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.householdId, t.recipientUserId], foreignColumns: [users.householdId, users.id] }).onDelete("cascade"),
    uniqueIndex("notifications_dedupe_uq").on(t.dedupeKey),
    index("notifications_due_idx").on(t.state, t.nextAttemptAt),
  ],
);

