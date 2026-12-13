import { getDb } from "@/server/db";
import { hasActiveConsent } from "@/server/consent";
import type { SessionUser } from "@/server/auth/sessions";
import { elderLabel } from "@/server/demo";
import { LANGUAGE_NAMES, type VoiceLanguage } from "@/server/voice/language";

/** Non-medical household facts both roles may see: names, demo status, consent state. */
export async function getHouseholdOverview(actor: SessionUser) {
  const db = getDb();
  const household = await db.query.households.findFirst({ where: (h, { eq }) => eq(h.id, actor.householdId) });
  const elder = await db.query.users.findFirst({
    where: (u, { and, eq }) => and(eq(u.householdId, actor.householdId), eq(u.role, "elder")),
  });
  if (!household || !elder) throw new Error("household not found for a valid session");
  return {
    name: household.name,
    isSyntheticDemo: household.isSyntheticDemo,
    expiresAt: household.expiresAt,
    // A fresh demonstration household starts with a placeholder name; once the elder has given their own name, that is what the family sees.
    elderName: elderLabel(elder),
    ageYears: elder.ageYears,
    language: LANGUAGE_NAMES[elder.preferredLanguage as VoiceLanguage] ?? null,
    consentActive: await hasActiveConsent(actor.householdId),
    setupDone: Boolean(elder.onboardedAt),
  };
}
