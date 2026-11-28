CREATE TYPE "public"."alert_state" AS ENUM('open', 'acknowledged', 'escalated', 'closed');--> statement-breakpoint
CREATE TYPE "public"."delivery_state" AS ENUM('pending', 'provider_accepted', 'delivered', 'acknowledged', 'failed', 'escalated');--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"source" text NOT NULL,
	"urgent_kind" text,
	"turn_id" uuid,
	"state" "alert_state" DEFAULT 'open' NOT NULL,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	"escalated_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"alert_id" uuid,
	"prompt_id" uuid,
	"recipient_user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"channel" text NOT NULL,
	"level" integer DEFAULT 0 NOT NULL,
	"state" "delivery_state" DEFAULT 'pending' NOT NULL,
	"provider_ref" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"last_error" text,
	"evidence" text,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proactive_prompts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"medication_id" uuid,
	"slot" "medication_slot",
	"local_date" date NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"turn_id" uuid,
	"state" text DEFAULT 'scheduled' NOT NULL,
	"shown_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"unanswered_at" timestamp with time zone,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_turn_id_conversation_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."conversation_turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_prompt_id_proactive_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."proactive_prompts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_household_id_recipient_user_id_users_household_id_id_fk" FOREIGN KEY ("household_id","recipient_user_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proactive_prompts" ADD CONSTRAINT "proactive_prompts_turn_id_conversation_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."conversation_turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proactive_prompts" ADD CONSTRAINT "proactive_prompts_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alerts_one_open_uq" ON "alerts" USING btree ("elder_id") WHERE "alerts"."state" in ('open','escalated');--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe_uq" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_due_idx" ON "notifications" USING btree ("state","next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_dedupe_uq" ON "proactive_prompts" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "prompts_elder_state_idx" ON "proactive_prompts" USING btree ("elder_id","state","due_at");