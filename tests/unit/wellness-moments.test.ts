import { describe, expect, it } from "vitest";
import { looksLikeWellnessNote } from "@/server/care/wellness";

// The hint only decides whether the model is asked a narrow question; it never writes anything.
describe("family moments reach the wellness question", () => {
  it.each([
    "Nenu ee roju lunch lo tomato pappu chesanu",
    "Pakkinti ammayi pelli next Sunday, nenu veltunna",
    "Naa manavaralini chala miss avutunna",
    "పక్కింటి అమ్మాయి పెళ్లికి వెళ్తున్నాను",
    "मुझे अपनी पोती की बहुत याद आती है",
    "I am going to the wedding on Sunday",
  ])("asks about: %s", (s) => expect(looksLikeWellnessNote(s)).toBe(true));
  it.each(["what is the time", "nenu ela unnanu ani adagandi pm", "play some music"])("does not ask about: %s", (s) => expect(looksLikeWellnessNote(s)).toBe(false));
});
