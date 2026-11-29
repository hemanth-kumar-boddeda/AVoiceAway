CREATE TABLE "family_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"elder_id" uuid NOT NULL,
	"name" text NOT NULL,
	"relation" text,
	"phone" text NOT NULL,
	"is_emergency" boolean DEFAULT false NOT NULL,
	"added_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "family_contacts" ADD CONSTRAINT "family_contacts_household_id_elder_id_users_household_id_id_fk" FOREIGN KEY ("household_id","elder_id") REFERENCES "public"."users"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "family_contacts_elder_phone_uq" ON "family_contacts" USING btree ("elder_id","phone");
