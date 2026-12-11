import type { Emotion } from "@/server/providers/types";
import { limitToOneQuestion } from "./reply-shape";
import { stripDirections } from "./speech";

/**
 * The structured reply the conversation model is asked for: what kind of turn this is, how it should sound, and the
 * words. The code, not the model, enforces the rules that must hold: at most one question, no question in a "listen"
 * reply, no two questions in a row, and no stage directions in the words.
 */
export const MODES = ["listen", "continue", "ask", "comfort"] as const;
export type Mode = (typeof MODES)[number];
export const EMOTIONS: readonly Emotion[] = ["neutral", "warm", "joy", "amused", "soft", "calm"];

export type StructuredReply = { mode: Mode; emotion: Emotion; text: string; /** The model's care proposal, unvalidated: see care/intent.ts */ care?: unknown; /** Other unvalidated proposals: see onboarding.ts and care/spoken-consent.ts */ profile?: unknown; sharing?: unknown; confirm?: unknown; new_medicine?: unknown };

const QUESTION_MARK = /[?？]/;
const isMode = (v: unknown): v is Mode => typeof v === "string" && (MODES as readonly string[]).includes(v);
const isEmotion = (v: unknown): v is Emotion => typeof v === "string" && (EMOTIONS as readonly string[]).includes(v);

/** Reads the model's answer. A model that ignored the format still gets its words spoken: plain text becomes a neutral "continue". */
export function parseStructuredReply(raw: string): StructuredReply {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const j = JSON.parse(trimmed.slice(start, end + 1)) as { mode?: unknown; emotion?: unknown; text?: unknown; care?: unknown; profile?: unknown; sharing?: unknown; confirm?: unknown; new_medicine?: unknown };
      if (typeof j.text === "string" && stripDirections(j.text)) {
        return { mode: isMode(j.mode) ? j.mode : "continue", emotion: isEmotion(j.emotion) ? j.emotion : "warm", text: stripDirections(j.text), care: j.care, profile: j.profile, sharing: j.sharing, confirm: j.confirm, new_medicine: j.new_medicine };
      }
    } catch {
      /* fall through to plain text */
    }
  }
  // A half-formed JSON object must never be read aloud as braces and keys: keep only the words of its text field.
  const partial = /"text"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(trimmed);
  const plain = stripDirections(partial ? partial[1].replace(/\\n/g, " ").replace(/\\"/g, '"') : trimmed.startsWith("{") ? "" : trimmed);
  return { mode: "continue", emotion: "warm", text: plain };
}

const dropQuestions = (text: string) => {
  const kept = (text.match(/[^.!?？।]*[.!?？।]+|[^.!?？।]+$/g) ?? [text]).filter((s) => !QUESTION_MARK.test(s)).map((s) => s.trim()).filter(Boolean);
  return kept.join(" ");
};

/**
 * Applies the rules to a parsed reply. `previousEndedWithQuestion`: the last AVoiceAway reply asked something, so this one
 * should not ask again right away (an older person is not interviewed). If removing the question would leave nothing,
 * the question stays.
 */
export function shapeReply(reply: StructuredReply, previousEndedWithQuestion: boolean): StructuredReply {
  let text = limitToOneQuestion(reply.text);
  const wantsNoQuestion = reply.mode === "listen" || (previousEndedWithQuestion && reply.mode !== "comfort");
  if (wantsNoQuestion && QUESTION_MARK.test(text)) text = dropQuestions(text) || text;
  const mode: Mode = !QUESTION_MARK.test(text) && reply.mode === "ask" ? "continue" : reply.mode;
  return { ...reply, mode, text };
}

export const endedWithQuestion = (text: string | undefined) => !!text && QUESTION_MARK.test(text.trim().slice(-2));
