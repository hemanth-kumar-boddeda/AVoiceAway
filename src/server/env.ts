import type { VerificationResult } from "@/server/providers/types";
import { getVerificationCache } from "@/server/providers/verification";

export type ProviderStatus = {
  configured: boolean;
  /** True only after a real call succeeded since this server started. Never inferred from a key being present. */
  verified: boolean;
  label: string;
};

type Env = Record<string, string | undefined>;
type Verifications = Partial<Record<"sarvam" | "anthropic" | "gemini" | "elevenlabs", VerificationResult>>;

function status(value: string | undefined, result?: VerificationResult): ProviderStatus {
  if (!value?.trim()) return { configured: false, verified: false, label: "key not set" };
  if (result?.ok) return { configured: true, verified: true, label: `verified ${result.at}` };
  if (result) return { configured: true, verified: false, label: `verification failed: ${result.message ?? "unknown error"}` };
  return { configured: true, verified: false, label: "configured — connectivity not verified" };
}

/** Never throws: missing keys are a normal state for keyless startup. */
export function providerStatus(env: Env = process.env, verifications: Verifications = {}) {
  return {
    sarvam: status(env.SARVAM_API_KEY, verifications.sarvam),
    anthropic: status(env.ANTHROPIC_API_KEY, verifications.anthropic),
    gemini: status(env.GEMINI_API_KEY, verifications.gemini),
    elevenlabs: status(env.ELEVENLABS_API_KEY, verifications.elevenlabs),
  };
}

/** Status including the latest in-process verification, for pages and /api/health. */
export function currentProviderStatus() {
  return providerStatus(process.env, getVerificationCache());
}
