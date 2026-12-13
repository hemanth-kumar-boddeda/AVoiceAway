import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/server/db";
import { schema } from "@/server/db";
import type { Tx } from "@/server/auth/sessions";
import type { Slot } from "./time";

export type Med = { id: string; name: string; aliases: string[]; slots: Slot[] };

/** The elder's active medicines with their scheduled parts of the day. Always scoped to the household and elder. */
export async function loadMedications(db: Db | Tx, householdId: string, elderId: string): Promise<Med[]> {
  const { medications: m, medicationSlots: s } = schema;
  const rows = await db
    .select({ id: m.id, name: m.name, aliases: m.aliases, slot: s.slot, dueTime: s.dueTime })
    .from(m)
    .leftJoin(s, eq(s.medicationId, m.id))
    .where(and(eq(m.householdId, householdId), eq(m.elderId, elderId), eq(m.active, true)))
    .orderBy(asc(m.name), asc(s.dueTime));
  const byId = new Map<string, Med>();
  for (const r of rows) {
    const med = byId.get(r.id) ?? { id: r.id, name: r.name, aliases: r.aliases, slots: [] };
    if (r.slot && !med.slots.includes(r.slot)) med.slots.push(r.slot);
    byId.set(r.id, med);
  }
  return [...byId.values()];
}

/** How AVoiceAway says a medicine: the name the household uses ("BP tablet"), else the name without a demo label. */
export const displayName = (m: Med): string => m.aliases[0] ?? m.name.replace(/\s*\([^)]*\)\s*$/, "").trim();

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const names = (m: Med) => [m.name.replace(/\s*\([^)]*\)\s*$/, ""), ...m.aliases].map(norm).filter((n) => n.length >= 3);

export type MedMatch = { med: Med } | { med: null; reason: "none" | "ambiguous"; candidates: Med[] };

/**
 * Which medicine is meant. The model's reference is only a hint: it is accepted when it names exactly one medicine on
 * the list and does not contradict a medicine named in the person's own words. Anything else is a question, never a guess.
 */
export function matchMedication(meds: Med[], ref: string | null | undefined, transcript: string): MedMatch {
  const said = norm(transcript);
  const mentioned = meds.filter((m) => names(m).some((n) => said.includes(n)));
  const r = ref ? norm(ref) : "";
  const referred = r ? meds.filter((m) => names(m).includes(r)) : [];
  if (mentioned.length === 1 && (referred.length === 0 || referred[0].id === mentioned[0].id)) return { med: mentioned[0] };
  if (mentioned.length > 1) return { med: null, reason: "ambiguous", candidates: mentioned };
  if (mentioned.length === 1) return { med: null, reason: "ambiguous", candidates: [mentioned[0], ...referred] };
  if (referred.length === 1) return { med: referred[0] };
  return { med: null, reason: "none", candidates: meds };
}

// Words that say "a medicine" without saying which one, in English, Telugu, Hindi and romanized forms, plus joining words.
const GENERIC = new Set(
  "tablet tablets tab tabs pill pills medicine medicines medication tablet's goli golī golee dawa dawai dava davai mandu maatra matra the my a of ki ka ke wala wali walī టాబ్లెట్ టాబ్లెట్లు టాబ్లెట్స్ మాత్ర మాత్రలు మందు మందులు గోలీ గోళీ టాబ్ टैबलेट टेबलेट गोली गोलियां गोलियाँ दवा दवाई दवाइयां की का के वाली वाला".split(" "),
);
const tokens = (s: string) => norm(s).split(" ").filter((t) => t.length >= 2 && !GENERIC.has(t));

/**
 * Whether the person's own words point at THIS medicine: a full name or alias, or a distinctive word of one ("BP" in
 * "BP టాబ్లెట్", "sugar" in "sugar ki goli"). Generic words ("tablet", "మాత్ర", "गोली", "that") never count.
 */
export const namesThisMedication = (med: Med, transcript: string): boolean => {
  const said = norm(transcript);
  if (names(med).some((n) => said.includes(n))) return true;
  const heard = new Set(tokens(transcript));
  return [med.name.replace(/\s*\([^)]*\)\s*$/, ""), ...med.aliases].some((n) => tokens(n).some((t) => heard.has(t)));
};

/** The medicines the person named, in the order she said them (a name, an alias or a distinctive word of one). */
export const namedInOrder = (meds: Med[], transcript: string): Med[] => {
  const said = norm(transcript);
  const at = (m: Med) => Math.min(...[m.name.replace(/\s*\([^)]*\)\s*$/, ""), ...m.aliases].flatMap((n) => [norm(n), ...tokens(n)]).filter((t) => t.length >= 2).map((t) => said.indexOf(t)).filter((i) => i >= 0), Infinity);
  return meds.filter((m) => namesThisMedication(m, transcript)).sort((a, b) => at(a) - at(b));
};

/** Whether the person's own words name one of their medicines. */
export const mentionsMedication = (meds: Med[], transcript: string): boolean => {
  const said = norm(transcript);
  return meds.some((m) => names(m).some((n) => said.includes(n)));
};
