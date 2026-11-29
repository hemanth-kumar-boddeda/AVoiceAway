import Link from "next/link";
import { currentProviderStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { currentUser } from "@/server/http";
import { PairForm, StartDemoButton } from "./ui/actions";

export const dynamic = "force-dynamic";

const PROVIDERS = [
  { key: "sarvam", name: "Sarvam AI (speech)", env: "SARVAM_API_KEY" },
  { key: "anthropic", name: "Claude API (understanding)", env: "ANTHROPIC_API_KEY" },
  { key: "gemini", name: "Gemini API (understanding)", env: "GEMINI_API_KEY" },
  { key: "elevenlabs", name: "ElevenLabs (AVoiceAway's voice)", env: "ELEVENLABS_API_KEY" },
] as const;

export default async function Home() {
  const providers = currentProviderStatus();
  const llm = selectLlm();
  // The landing page must render even when the database is down.
  const user = await currentUser().catch(() => null);

  return (
    <>
      <header>
        <h1 className="text-4xl font-bold">AVoiceAway</h1>
        <p className="text-xl text-stone-700">Miles apart. Still together.</p>
        <p className="text-base text-stone-700">Voice-first family care. Spoken name: A Voice Away.</p>
      </header>

      {/* Product first: the demo and pairing come before the operator's service status. */}
      {user && (
        <section className="card">
          <p>
            This device is signed in as <strong>{user.displayName}</strong>.{" "}
            <Link className="font-semibold underline" href={user.role === "elder" ? "/elder" : "/caregiver"}>
              Continue
            </Link>
          </p>
        </section>
      )}

      <section className="card flex flex-col gap-3" aria-labelledby="demo-heading">
        <h2 id="demo-heading" className="text-lg font-bold">Try the demo</h2>
        <p className="text-stone-700">Creates a private, synthetic household that expires after 24 hours. No real health data.</p>
        <StartDemoButton />
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="pair-heading">
        <h2 id="pair-heading" className="text-lg font-bold">Pair this device</h2>
        <p className="text-stone-700">Enter the one-time code shown on the caregiver&apos;s screen.</p>
        <PairForm />
      </section>

      <section className="card" aria-labelledby="providers-heading">
        <h2 id="providers-heading" className="mb-2 text-lg font-bold">Service status</h2>
        <ul className="flex flex-col gap-2">
          {PROVIDERS.map((p) => {
            const s = providers[p.key];
            return (
              <li key={p.key} data-testid={`provider-${p.key}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {p.name}
                  {llm.provider === p.key && <strong className="ml-2 text-sm muted">(in use)</strong>}
                </span>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${s.verified ? "chip-ok" : s.configured ? "chip-warn" : "chip-bad"}`}>
                  {s.configured ? s.label : `${p.env} not set`}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-sm text-stone-700">
          Voice needs Sarvam (listening), one conversation provider (Claude or Gemini; set LLM_PROVIDER to choose) and ElevenLabs for AVoiceAway&rsquo;s spoken voice (without it, Sarvam speaks). &ldquo;Configured&rdquo; only means a key is present; it is shown as verified after a signed-in device runs the connectivity check.
        </p>
      </section>
    </>
  );
}
