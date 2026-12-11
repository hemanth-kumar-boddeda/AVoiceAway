import { and, eq, sql } from "drizzle-orm";
import type { SessionUser } from "@/server/auth/sessions";
import { schema } from "@/server/db";
import { appendCareEvent } from "@/server/events";
import type { VoiceLanguage } from "@/server/voice/language";
import { mentionsMedicineWord } from "./intent";
import { mentionsMedication } from "./medications";
import { expireOpenPending, type CarePlan } from "./service";

/**
 * A regular medicine mentioned in conversation ("I take X every morning"). This is a SCHEDULE being described, not a report that
 * a dose was taken. After a spoken yes it is kept only as a draft for the family to check against the prescription: no dose,
 * no reminder, nothing on the medicine list.
 */
export const MEDICINE_PENDING = "med_draft";

const HABIT = /రోజూ|ప్రతి\s*రోజు|కొత్త మందు|చేర్చ|గుర్తు\s*చేయ|\bdaily\b|\bevery (?:day|morning|afternoon|evening|night)\b|\bnew (?:medicine|tablet)\b|\badd\b|\bremind\b|\broz\b|रोज़|रोज|हर दिन/iu;
const TAKES = /వేసుకుంట|vesukunta|\btake\b|\btaking\b|लेत|खात/iu;
const SLOTS: [string, RegExp, [string, string, string]][] = [
  ["morning", /morning|subah|ఉదయం|పొద్దున|सुबह/iu, ["ఉదయం", "सुबह", "morning"]],
  ["afternoon", /afternoon|noon|lunch|dopahar|మధ్యాహ్నం|दोपहर/iu, ["మధ్యాహ్నం", "दोपहर", "afternoon"]],
  ["evening", /evening|shaam|సాయంత్రం|शाम/iu, ["సాయంత్రం", "शाम", "evening"]],
  ["night", /night|bedtime|raat|రాత్రి|रात/iu, ["రాత్రి", "रात", "night"]],
];

type C = { actor: SessionUser; language: VoiceLanguage; now: Date };
type Payload = { name: string; slots: string[] };
const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);
const say = (text: string, mode: "ask" | "continue" = "continue") => ({ text, mode, emotion: "warm" as const });

/** Null unless the person's own words describe a habit and contain the proposed name. A name with a number (a dose) is refused. */
export function planMedicineDraft(c: C, transcript: string, proposal: unknown, meds: Parameters<typeof mentionsMedication>[0]): CarePlan | null {
  const said = transcript.normalize("NFC");
  const raw = (proposal as { name?: unknown } | null)?.name;
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!name || name.length > 40 || /\d/.test(name) || name.split(" ").length > 4) return null;
  if (!said.toLowerCase().includes(name.toLowerCase())) return null;
  if (!HABIT.test(said) || !(mentionsMedicineWord(said) || TAKES.test(said))) return null;
  if (mentionsMedication(meds, name)) return null; // already on the list
  const slots = SLOTS.filter(([, re]) => re.test(said));
  const when = slots.map(([, , w]) => w[c.language === "te-IN" ? 0 : c.language === "hi-IN" ? 1 : 2]).join(", ");
  const l = c.language;
  return {
    reply: say(
      T(
        l,
        `${name}${when ? `, ${when}` : ""}: మీ కుటుంబం ప్రిస్క్రిప్షన్ చూసి సరిచూడటానికి రాసి పెట్టనా? అవునా, కాదా?`,
        `${name}${when ? `, ${when}` : ""}: आपका परिवार पर्चे से मिला ले, इसके लिए लिख लूँ? हाँ या नहीं?`,
        `Shall I write down ${name}${when ? `, ${when}` : ""} for your family to check against the prescription? Yes or no?`,
      ),
      "ask",
    ),
    outcome: { kind: "confirmation_needed", detail: { medicine: "draft" } },
    apply: async (tx) => {
      await expireOpenPending(tx, c.actor.userId);
      await tx.insert(schema.pendingCareActions).values({ householdId: c.actor.householdId, elderId: c.actor.userId, kind: MEDICINE_PENDING, payload: { name, slots: slots.map(([s]) => s) } satisfies Payload, expiresAt: new Date(c.now.getTime() + 5 * 60_000) });
    },
  };
}

export function planMedicineAnswer(c: C, row: { id: string; payload: unknown }, answer: "yes" | "no"): CarePlan {
  const { name, slots } = row.payload as Payload;
  const l = c.language;
  return {
    reply: say(
      answer === "yes"
        ? T(l, "సరే, రాసి పెట్టాను. మీ కుటుంబం సరిచూసే వరకు నేను గుర్తు చేయను.", "ठीक है, लिख लिया। परिवार के जाँचने तक याद नहीं दिलाया जाएगा।", "Okay, written down. There is no reminder until your family has checked it.")
        : T(l, "సరే, రాయలేదు.", "ठीक है, नहीं लिखा।", "Okay, I haven't written it down."),
    ),
    outcome: { kind: answer === "yes" ? "recorded" : "declined", detail: { medicine: "draft" } },
    apply: async (tx) => {
      const claimed = await tx.update(schema.pendingCareActions).set({ state: answer === "yes" ? "confirmed" : "declined", resolvedAt: sql`now()` }).where(and(eq(schema.pendingCareActions.id, row.id), eq(schema.pendingCareActions.state, "pending"))).returning({ id: schema.pendingCareActions.id });
      if (!claimed.length || answer !== "yes") return;
      const open = await tx.select({ name: schema.medicationDrafts.heardName }).from(schema.medicationDrafts).where(and(eq(schema.medicationDrafts.elderId, c.actor.userId), eq(schema.medicationDrafts.status, "draft")));
      if (open.some((d) => d.name.toLowerCase() === name.toLowerCase())) return;
      await tx.insert(schema.medicationDrafts).values({ householdId: c.actor.householdId, elderId: c.actor.userId, heardName: name, heardSlots: slots });
      await appendCareEvent(tx, { householdId: c.actor.householdId, actorUserId: c.actor.userId, type: "medication.draft_created", payload: {} });
    },
  };
}
