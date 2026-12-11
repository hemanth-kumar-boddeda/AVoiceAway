import { providerStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { currentUser } from "@/server/http";
import { getSetup, getUiLanguage } from "@/server/voice/persona";
import { voiceTuning } from "@/lib/vad";
import { VoiceSessionProvider } from "./voice-session";

/**
 * Every elder screen shares ONE hands-free voice session (microphone, audio element, conversation), so spoken navigation
 * ("open My Day") moves between screens without ending the listening. Anyone who is not a signed-in elder gets the page as is;
 * the pages redirect them themselves.
 */
export default async function ElderLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser("elder");
  if (!user || user.role !== "elder") return children;
  const [setup, lang] = await Promise.all([getSetup(user.userId), getUiLanguage(user.userId)]);
  const llm = selectLlm();
  const voiceReady = providerStatus().sarvam.configured && Boolean(llm.provider);
  return (
    <VoiceSessionProvider micAvailable={voiceReady} textAvailable={Boolean(llm.provider) && setup.onboarded} lang={lang} onboarding={!setup.onboarded} tuning={voiceTuning(process.env)}>
      {children}
    </VoiceSessionProvider>
  );
}
