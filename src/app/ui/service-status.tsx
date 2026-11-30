import { currentProviderStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";

const PROVIDERS = [
  { key: "sarvam", name: "Sarvam AI (speech)", env: "SARVAM_API_KEY" },
  { key: "anthropic", name: "Claude API (understanding)", env: "ANTHROPIC_API_KEY" },
  { key: "gemini", name: "Gemini API (understanding)", env: "GEMINI_API_KEY" },
  { key: "elevenlabs", name: "ElevenLabs (AVoiceAway's voice)", env: "ELEVENLABS_API_KEY" },
] as const;

/** Which voice services are configured here. Operators and caregivers see it under settings, not on the first screen. */
export function ServiceStatus() {
  const providers = currentProviderStatus();
  const llm = selectLlm();
  return (
    <details>
      <summary>Service status</summary>
      <ul className="mt-3 flex flex-col gap-2">
        {PROVIDERS.map((p) => {
          const s = providers[p.key];
          // Once one conversation provider is in use, the unconfigured alternative is not a problem: do not show it as an error.
          if ((p.key === "anthropic" || p.key === "gemini") && llm.provider && llm.provider !== p.key && !s.configured) return null;
          // ElevenLabs is optional (Sarvam speaks without it).
          if (p.key === "elevenlabs" && !s.configured) {
            return (
              <li key={p.key} data-testid={`provider-${p.key}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>{p.name}</span>
                <span className="chip">optional, not used</span>
              </li>
            );
          }
          return (
            <li key={p.key} data-testid={`provider-${p.key}`} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {p.name}
                {llm.provider === p.key && <strong className="ml-2 text-sm muted">(in use)</strong>}
              </span>
              <span className={`chip ${s.verified ? "chip-ok" : s.configured ? "chip-warn" : "chip-bad"}`}>{s.configured ? s.label : `${p.env} not set`}</span>
            </li>
          );
        })}
      </ul>
      <p className="muted mt-3 text-sm">
        Voice needs Sarvam (listening), one conversation provider (Claude or Gemini; set LLM_PROVIDER to choose) and ElevenLabs for AVoiceAway&rsquo;s spoken voice (without it, Sarvam speaks). &ldquo;Configured&rdquo; only means a key is present; it is shown as verified after a signed-in device runs the connectivity check.
      </p>
    </details>
  );
}
