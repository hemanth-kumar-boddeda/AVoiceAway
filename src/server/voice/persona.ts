import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { extractName } from "./onboarding";

/** What the elder can choose. AVoiceAway is always an AI: these change the voice and the manner, never who it claims to be. */
export const COMPANION_VOICES = ["female", "male"] as const;
export const COMPANION_STYLES = ["friend", "family"] as const;
export type CompanionVoice = (typeof COMPANION_VOICES)[number];
export const COMPANION_ADDRESSES = ["respectful", "amma", "nanna"] as const;
export type CompanionStyle = (typeof COMPANION_STYLES)[number];
export type CompanionAddress = (typeof COMPANION_ADDRESSES)[number];
export const SPEECH_PACES = ["slow", "normal", "fast"] as const;
export type SpeechPace = (typeof SPEECH_PACES)[number];
/** Multiplier on the voice engine's own pace. "normal" leaves the server's configured pace alone. */
export const PACE_FACTOR: Record<SpeechPace, number | undefined> = { slow: 0.8, normal: undefined, fast: 1.2 };
export type Persona = { voice: CompanionVoice; style: CompanionStyle; address: CompanionAddress; pace: SpeechPace };
export const DEFAULT_PERSONA: Persona = { voice: "female", style: "friend", address: "respectful", pace: "normal" };

/** The word used to call the elder affectionately in Telugu, or "" for the respectful default. Hindi always uses जी and आप. */
export const addressWord = (a: CompanionAddress): string => (a === "amma" ? "అమ్మా" : a === "nanna" ? "నాన్నగారు" : "");

const pick = <T extends string>(all: readonly T[], v: unknown, fallback: T): T => (all as readonly unknown[]).includes(v) ? (v as T) : fallback;

export async function getPersona(userId: string): Promise<Persona> {
  const [u] = await getDb().select({ voice: schema.users.companionVoice, style: schema.users.companionStyle, address: schema.users.companionAddress, pace: schema.users.speechPace }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return { voice: pick(COMPANION_VOICES, u?.voice, "female"), style: pick(COMPANION_STYLES, u?.style, "friend"), address: pick(COMPANION_ADDRESSES, u?.address, "respectful"), pace: pick(SPEECH_PACES, u?.pace, "normal") };
}

export async function setPersona(userId: string, change: Partial<Persona>): Promise<Persona> {
  const next = { ...(await getPersona(userId)), ...change };
  await getDb().update(schema.users).set({ companionVoice: next.voice, companionStyle: next.style, companionAddress: next.address, speechPace: next.pace }).where(eq(schema.users.id, userId));
  return next;
}

// ── first-run setup ──────────────────────────────────────────────────────────────────────────────────────────────
export const SETUP_LANGUAGES = ["te-IN", "hi-IN", "en-IN"] as const;
export type SetupLanguage = (typeof SETUP_LANGUAGES)[number];

export async function getSetup(userId: string): Promise<{ language: SetupLanguage; onboarded: boolean; name: string | null; languageChosen: boolean }> {
  const [u] = await getDb().select({ language: schema.users.preferredLanguage, at: schema.users.onboardedAt, name: schema.users.preferredName, ui: schema.users.uiLanguage }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  // languageChosen: the elder has picked a language (screen or voice). Until then nothing is spoken in a guessed language.
  return { language: pick(SETUP_LANGUAGES, u?.language, "te-IN"), onboarded: Boolean(u?.at), name: u?.name ?? null, languageChosen: Boolean(u?.ui) };
}

export async function setSetup(userId: string, change: { language?: SetupLanguage; name?: string; onboarded?: true }) {
  const set: Partial<typeof schema.users.$inferInsert> = {};
  if (change.language) {
    set.preferredLanguage = change.language;
    set.uiLanguage = change.language; // choosing a language changes what the screen says too
  }
  // Opening setup again and finishing it keeps the first finish time.
  if (change.onboarded) set.onboardedAt = sql`coalesce(${schema.users.onboardedAt}, now())` as unknown as Date;
  // A typed name passes the same check as a spoken one. Blank means "leave it as it is".
  if (change.name?.trim()) {
    const name = extractName(change.name);
    if (!name) throw new AppError(400, "invalid_name", "Please use just the name: letters only, up to three words.");
    set.preferredName = name;
    set.displayName = name;
  }
  if (Object.keys(set).length) {
    await getDb().transaction(async (tx) => {
      const [u] = await tx.update(schema.users).set(set).where(eq(schema.users.id, userId)).returning({ householdId: schema.users.householdId });
      // Tells open family screens to re-read the name. The event carries no name or care detail.
      if (u && set.preferredName) await appendCareEvent(tx, { householdId: u.householdId, actorUserId: userId, type: "profile.updated" });
    });
  }
  return getSetup(userId);
}

/** The language the elder screen is written in. English until the elder picks one. */
export async function getUiLanguage(userId: string): Promise<SetupLanguage> {
  const [u] = await getDb().select({ l: schema.users.uiLanguage }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return pick(SETUP_LANGUAGES, u?.l, "en-IN");
}
