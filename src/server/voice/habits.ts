import type { ChatMessage } from "@/server/providers/types";

// Stock words that read as a tic when repeated. Counted over the last few replies; the model is told to rest the ones leaned on.
const TICS = ["అయ్యో", "అవునా", "కదా", "కదండీ", "అండి", "చెప్పండి", "గారు", "ఓహో", "సరే", "అరే", "అమ్మా", "oh no", "అయ్యయ్యో"];
const RECENT = 6;

/** Words the last few assistant replies already leaned on (two or more times, or in the very last reply), so the next reply can avoid them. */
export function overusedWords(history: ChatMessage[]): string[] {
  const replies = history.filter((m) => m.role === "assistant").slice(-RECENT).map((m) => m.content);
  const last = replies[replies.length - 1] ?? "";
  return TICS.filter((w) => replies.filter((r) => r.includes(w)).length >= 2 || last.includes(w));
}

/** Words that open a reply; the last two openers are also rested (so no two replies start alike). */
export function recentOpeners(history: ChatMessage[]): string[] {
  return history.filter((m) => m.role === "assistant").slice(-2).map((m) => m.content.trim().split(/[\s,.!?…]+/)[0]).filter((w) => w && w.length <= 12);
}
