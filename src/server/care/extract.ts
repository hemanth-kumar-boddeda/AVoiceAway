import type { ChatProvider } from "@/server/providers/types";
import type { Med } from "./medications";
import { displayName } from "./medications";
import { parseCare, type CareIntent } from "./intent";

/**
 * A small, separate question to the model, asked only when the person NAMED one of their medicines but the main reply
 * carried no care proposal. A narrow task is followed far more reliably than an optional field in a chatty reply.
 * The answer is still only a proposal: the same gates and the same "yes" apply.
 */
export async function extractMedicationReport(chat: ChatProvider, transcript: string, meds: Med[], signal?: AbortSignal, lastSaathi?: string): Promise<CareIntent | null> {
  const list = meds.map((m) => `"${displayName(m)}"`).join(", ");
  const raw = await chat.reply({
    system: [
      "You read one sentence an older person said (Telugu, Hindi, English or a mix) and decide whether they REPORTED taking, or not taking, one of their medicines.",
      `Their medicines: ${list}.`,
      'Answer with ONLY a JSON object. If they report it: {"action":"report_medication","medication":"<exact name from the list>","status":"taken" or "not_taken","slot":"morning"|"afternoon"|"evening"|"night" only if they said it,"day":"today" or "yesterday"}.',
      'Use "not_taken" only when they say they did not take it. If it is a question, a hypothetical, about someone else, or unclear, answer {"action":"none"}.',
      "Examples:",
      '"Actually I did not take the BP tablet" -> {"action":"report_medication","medication":"BP tablet","status":"not_taken"}',
      '"నేను ఉదయం BP టాబ్లెట్ వేసుకున్నా" -> {"action":"report_medication","medication":"BP tablet","status":"taken","slot":"morning"}',
      '"कल रात sugar tablet नहीं ली" -> {"action":"report_medication","medication":"sugar tablet","status":"not_taken","slot":"night","day":"yesterday"}',
      '"my BP tablet is finished" -> {"action":"none"}',
      'If the assistant just asked which medicine they took and they answer with a medicine name, that is {"action":"report_medication","status":"taken", "medication": <that name>}.',
      'Everyday words for a medicine all count: మాత్ర, బిళ్ళ, మందు, టాబ్లెట్, गोली, दवा, tablet, goli, matra, billa. If they say they took "a tablet" without saying which one, still answer report_medication with no "medication" field.',
      '"ఈరోజు మాత్ర వేసుకున్నా అమ్మా" -> {"action":"report_medication","status":"taken","day":"today"}',
      '"బిళ్ళ వేసుకున్నాను" -> {"action":"report_medication","status":"taken"}',
      '"aaj goli kha li" -> {"action":"report_medication","status":"taken","day":"today"}',
      '"morning BP matra vesukunna" -> {"action":"report_medication","medication":"BP tablet","status":"taken","slot":"morning"}',
    ].join("\n"),
    // When AVoiceAway had just asked "which tablet did you take?", a bare medicine name is the answer: they already said they took one.
    messages: lastSaathi && /\?\s*$/.test(lastSaathi.trim()) ? [{ role: "assistant", content: lastSaathi.slice(0, 300) }, { role: "user", content: transcript }] : [{ role: "user", content: transcript }],
    signal,
  });
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return parseCare(JSON.parse(raw.slice(start, end + 1)));
  } catch {
    return null;
  }
}
