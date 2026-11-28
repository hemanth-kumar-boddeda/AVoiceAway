import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

/** What the elder can choose. Saathi is always an AI: these change the voice and the manner, never who it claims to be. */
export const COMPANION_VOICES = ["female", "male"] as const;
export const COMPANION_STYLES = ["friend", "family"] as const;
export type CompanionVoice = (typeof COMPANION_VOICES)[number];
export type CompanionStyle = (typeof COMPANION_STYLES)[number];
export type Persona = { voice: CompanionVoice; style: CompanionStyle };
export const DEFAULT_PERSONA: Persona = { voice: "female", style: "friend" };

const pick = <T extends string>(all: readonly T[], v: unknown, fallback: T): T => (all as readonly unknown[]).includes(v) ? (v as T) : fallback;

export async function getPersona(userId: string): Promise<Persona> {
  const [u] = await getDb().select({ voice: schema.users.companionVoice, style: schema.users.companionStyle }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  return { voice: pick(COMPANION_VOICES, u?.voice, "female"), style: pick(COMPANION_STYLES, u?.style, "friend") };
}

export async function setPersona(userId: string, change: Partial<Persona>): Promise<Persona> {
  const next = { ...(await getPersona(userId)), ...change };
  await getDb().update(schema.users).set({ companionVoice: next.voice, companionStyle: next.style }).where(eq(schema.users.id, userId));
  return next;
}
