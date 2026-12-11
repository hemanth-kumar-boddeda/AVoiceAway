-- Finale hardening: households started by the authenticated presenter. Additive and nullable; no existing row changes.
ALTER TABLE "households" ADD COLUMN IF NOT EXISTS "presenter_authorized_at" timestamp with time zone;
