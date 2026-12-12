import { removeSaveClaims } from "@/server/care/claims";
import { givesDiagnosis, givesMedicationDirective } from "@/server/care/advice";
import { replyMatchesLanguage, type VoiceLanguage } from "./language";
import { stripDirections } from "./speech";

/**
 * VOICE_STREAMING, ordinary conversation only. The model writes {"mode":..,"emotion":..,"text":"..."} and the words are read as they arrive.
 * The first complete sentence may be spoken early ONLY when:
 *  - the JSON had nothing but mode/emotion before "text" (so no care, profile, sharing, confirm or medicine proposal has been made), and
 *  - the sentence passes the same checks the finished reply gets, and is left unchanged by them.
 * Anything else waits for the whole reply and the ordinary path.
 */
const BEFORE_TEXT = /^\s*\{\s*(?:"(?:mode|emotion)"\s*:\s*"[a-z]+"\s*,\s*){0,2}$/;
const END = /[.!?？।]/;

/** The words of the "text" field written so far, and whether the string has closed. null: not started, or something else came before it. */
export function textSoFar(raw: string): { text: string; closed: boolean } | null {
  const body = raw.trim().replace(/^```(?:json)?\s*/, "");
  const at = /"text"\s*:\s*"/.exec(body);
  if (!at || !BEFORE_TEXT.test(body.slice(0, at.index))) return null;
  let out = "";
  for (let i = at.index + at[0].length; i < body.length; i++) {
    const c = body[i];
    if (c === '"') return { text: out, closed: true };
    if (c !== "\\") { out += c; continue; }
    const n = body[i + 1];
    if (n === undefined) break; // an escape cut in half: wait for the rest
    if (n === "u") { const hex = body.slice(i + 2, i + 6); if (hex.length < 4) break; out += String.fromCharCode(parseInt(hex, 16)); i += 5; continue; }
    out += n === "n" ? " " : n === "t" ? " " : n; // \" \\ \/ ; a newline is read as a space, as parseStructuredReply does
    i += 1;
  }
  return { text: out, closed: false };
}

/** The first complete sentence of the reply so far, or null. A full stop inside a number ("3.5") or at the very end of what has arrived does not count: the next character must be known. */
export function firstSentence(raw: string): string | null {
  const t = textSoFar(raw);
  if (!t) return null;
  const s = t.text;
  for (let i = 0; i < s.length; i++) {
    if (!END.test(s[i])) continue;
    let j = i;
    while (j + 1 < s.length && END.test(s[j + 1])) j++;
    const next = s[j + 1];
    if (next === undefined ? t.closed : /\s/.test(next)) {
      const sentence = s.slice(0, j + 1).trim();
      return sentence || null;
    }
    i = j;
  }
  return null;
}

/** Same checks as the finished reply, applied to one sentence. Returns the sentence only if all pass and none of them would change it. */
export function earlySafe(sentence: string | null, ctx: { transcript: string; language: VoiceLanguage | null; careLanguage: VoiceLanguage }): string | null {
  if (!sentence || sentence.length < 4 || sentence.length > 240) return null;
  if (/[?？]/.test(sentence)) return null; // question rules (one question, none after a question) are decided on the whole reply
  if (stripDirections(sentence) !== sentence) return null;
  if (givesMedicationDirective(sentence) || givesDiagnosis(sentence, ctx.transcript)) return null;
  if (removeSaveClaims(sentence, ctx.careLanguage).text !== sentence) return null; // a "noted/saved" claim is never spoken early
  if (ctx.language && !replyMatchesLanguage(sentence, ctx.language)) return null;
  return sentence;
}

/** True when the spoken early sentence is exactly the start of the reply that will be stored, so what was heard is what is kept. */
export const matchesStored = (early: string, stored: string) => stored.trimStart().startsWith(early);
