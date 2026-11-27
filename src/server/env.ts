export type ProviderStatus = {
  configured: boolean;
  /** True only after a real connectivity check succeeds (Phase 2). Never inferred from a key being present. */
  verified: boolean;
  label: "key not set" | "configured — connectivity not verified";
};

type Env = Record<string, string | undefined>;

function status(value: string | undefined): ProviderStatus {
  const configured = Boolean(value?.trim());
  return configured
    ? { configured, verified: false, label: "configured — connectivity not verified" }
    : { configured, verified: false, label: "key not set" };
}

/** Never throws: missing keys are a normal state for keyless startup. */
export function providerStatus(env: Env = process.env) {
  return {
    sarvam: status(env.SARVAM_API_KEY),
    anthropic: status(env.ANTHROPIC_API_KEY),
  };
}
