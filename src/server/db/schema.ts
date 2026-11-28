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
export const pendingStateEnum = pgEnum("pending_care_state", ["pending", "confirmed", "declined", "expired"]);

export const households = pgTable("households", {
  id: id(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  // Synthetic demo households are isolated and expire; real households have expires_at = null.
  isSyntheticDemo: boolean("is_synthetic_demo").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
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
    // The elder's choice of how Saathi sounds (female|male) and how it speaks (friend|family). Only meaningful for the elder.
    companionVoice: text("companion_voice").notNull().default("female"),
    companionStyle: text("companion_style").notNull().default("friend"),
    // How Saathi addresses the elder: respectful (name and గారు / जी), or affectionate (అమ్మా / నాన్నగారు). The elder's own choice.
    companionAddress: text("companion_address").notNull().default("respectful"),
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
    // How a Saathi reply should sound (mode: listen|continue|ask|comfort, emotion: neutral|warm|joy|amused|soft|calm). Null for elder turns.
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

// A care action Saathi has PROPOSED and the elder has not yet confirmed. Nothing here is a care record: a medication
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
