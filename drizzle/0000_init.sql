CREATE TYPE "public"."medication_report_source" AS ENUM('elder_voice', 'elder_tap');--> statement-breakpoint
CREATE TYPE "public"."medication_report_status" AS ENUM('taken', 'not_taken');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('elder', 'caregiver');--> statement-breakpoint
CREATE TYPE "public"."medication_slot" AS ENUM('morning', 'afternoon', 'evening', 'night');--> statement-breakpoint
CREATE TYPE "public"."turn_role" AS ENUM('elder', 'assistant');--> statement-breakpoint
CREATE TYPE "public"."wellness_kind" AS ENUM('symptom', 'mood', 'meal', 'sleep', 'activity');--> statement-breakpoint
CREATE TABLE "care_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"household_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_user_id" uuid,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"text_version" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "conversation_turns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"role" "turn_role" NOT NULL,
	"text" text NOT NULL,
	"language" text,
	"idempotency_key" text,
	"latency_ms" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "device_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"household_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"device_label" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "device_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"is_synthetic_demo" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"role" "user_role" NOT NULL,
	"code_hash" text NOT NULL,
	"created_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"used_by_session" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invites_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "medication_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"medication_id" uuid NOT NULL,
	"slot" "medication_slot" NOT NULL,
	"local_date" date NOT NULL,
	"status" "medication_report_status" NOT NULL,
	"source" "medication_report_source" NOT NULL,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"turn_id" uuid,
	"excerpt" text,
	"superseded_by" uuid,
	"caregiver_seen_at" timestamp with time zone,
	"caregiver_seen_by" uuid
);
--> statement-breakpoint
CREATE TABLE "medication_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"medication_id" uuid NOT NULL,
	"slot" "medication_slot" NOT NULL,
	"due_time" time NOT NULL,
	CONSTRAINT "medication_slots_med_slot_uq" UNIQUE("medication_id","slot")
);
--> statement-breakpoint
CREATE TABLE "medications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"dose_text" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medications_household_id_id_uq" UNIQUE("household_id","id")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"role" "user_role" NOT NULL,
	"display_name" text NOT NULL,
	"preferred_language" text DEFAULT 'te-IN' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_household_id_id_uq" UNIQUE("household_id","id")
);
--> statement-breakpoint
CREATE TABLE "wellness_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"kind" "wellness_kind" NOT NULL,
	"label" text NOT NULL,
	"elder_words" text NOT NULL,
	"local_date" date NOT NULL,
	"turn_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "care_events" ADD CONSTRAINT "care_events_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_sessions" ADD CONSTRAINT "device_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_sessions" ADD CONSTRAINT "device_sessions_household_id_user_id_users_household_id_id_fk" FOREIGN KEY ("household_id","user_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_household_id_created_by_users_household_id_id_fk" FOREIGN KEY ("household_id","created_by") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medication_reports" ADD CONSTRAINT "medication_reports_turn_id_conversation_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."conversation_turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medication_reports" ADD CONSTRAINT "medication_reports_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medication_reports" ADD CONSTRAINT "medication_reports_household_id_medication_id_medications_household_id_id_fk" FOREIGN KEY ("household_id","medication_id") REFERENCES "public"."medications"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medication_slots" ADD CONSTRAINT "medication_slots_medication_id_medications_id_fk" FOREIGN KEY ("medication_id") REFERENCES "public"."medications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medications" ADD CONSTRAINT "medications_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_events" ADD CONSTRAINT "wellness_events_turn_id_conversation_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."conversation_turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wellness_events" ADD CONSTRAINT "wellness_events_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "care_events_household_id_idx" ON "care_events" USING btree ("household_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "consents_one_active_uq" ON "consents" USING btree ("elder_id","kind") WHERE "consents"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "turns_elder_idempotency_uq" ON "conversation_turns" USING btree ("elder_id","role","idempotency_key") WHERE "conversation_turns"."idempotency_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "med_reports_one_active_uq" ON "medication_reports" USING btree ("elder_id","medication_id","local_date","slot") WHERE "medication_reports"."superseded_by" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "users_one_elder_per_household_uq" ON "users" USING btree ("household_id") WHERE "users"."role" = 'elder';--> statement-breakpoint
CREATE UNIQUE INDEX "wellness_turn_kind_label_uq" ON "wellness_events" USING btree ("turn_id","kind","label") WHERE "wellness_events"."turn_id" is not null;