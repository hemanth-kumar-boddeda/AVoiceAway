CREATE TYPE "public"."pending_care_state" AS ENUM('pending', 'confirmed', 'declined', 'expired');--> statement-breakpoint
CREATE TABLE "pending_care_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"state" "pending_care_state" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "pending_care_actions" ADD CONSTRAINT "pending_care_actions_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pending_one_open_uq" ON "pending_care_actions" USING btree ("elder_id") WHERE "pending_care_actions"."state" = 'pending';