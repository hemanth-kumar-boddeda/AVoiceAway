/**
 * Keeps at most one question in a reply. Asking an older person two things at once is confusing when it is only heard
 * once, and the model sometimes does it despite being told not to. Later questions are dropped; statements are kept,
 * so nothing like the Call 112 instruction can be removed by this.
 */
export function limitToOneQuestion(text: string): string {
  const sentences = text.match(/[^.!?？।]*[.!?？।]+|[^.!?？।]+$/g);
  if (!sentences) return text;
  const isQuestion = (s: string) => /[?？]\s*$/.test(s);
  let seenQuestion = false;
  let dropped = false;
  const kept = sentences.filter((s) => {
    if (!isQuestion(s)) return true;
    if (!seenQuestion) {
      seenQuestion = true;
      return true;
    }
    dropped = true;
    return false;
  });
  return dropped ? kept.map((s) => s.trim()).join(" ") : text;
}
