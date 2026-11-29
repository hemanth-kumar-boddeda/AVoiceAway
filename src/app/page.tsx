import Link from "next/link";
import { currentProviderStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { currentUser } from "@/server/http";
import { PairForm, StartDemoButton } from "./ui/actions";
import { DemoStrip } from "./ui/demo-strip";

export const dynamic = "force-dynamic";

const PROVIDERS = [
  { key: "sarvam", name: "Sarvam AI (speech)", env: "SARVAM_API_KEY" },
  { key: "anthropic", name: "Claude API (understanding)", env: "ANTHROPIC_API_KEY" },
  { key: "gemini", name: "Gemini API (understanding)", env: "GEMINI_API_KEY" },
  { key: "elevenlabs", name: "ElevenLabs (AVoiceAway's voice)", env: "ELEVENLABS_API_KEY" },
] as const;

const MOMENTS = [
  { time: "8:05 am", said: "Nenu morning BP tablet vesukunna.", result: "AVoiceAway asks once. Only after her yes is it recorded, as something she said, never as proof." },
  { time: "1:30 pm", said: "Ravi is coming on Sunday. Remember that.", result: "It asks before keeping it. She can hear it, change it, or ask it to forget, by voice." },
  { time: "9:12 pm", said: "Naaku chala bayam ga undi.", result: "It asks what she needs. If she asks for help, her family is alerted, and it says plainly that it cannot call 112 for her." },
];

export default async function Home() {
  const providers = currentProviderStatus();
  const llm = selectLlm();
  // The landing page must render even when the database is down.
  const user = await currentUser().catch(() => null);

  return (
    <>
      <DemoStrip />
      <header className="land-head">
        <span className="wordmark">AVoiceAway</span>
        <a className="btn-primary" href="#judge">Try the demo</a>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">
            <span>Miles apart.</span>
            <span>Still together.</span>
          </h1>
          <p className="lede mt-5">A voice your mother can simply talk to, and a calm, honest view for the family who lives far away.</p>
          <div className="cta">
            <a className="btn-primary" href="#judge">Try the demo</a>
            <a className="btn-secondary" href="#day">See a day with Amma</a>
          </div>
          <p className="eyebrow mt-4">Telugu · Hindi · English · Tenglish · Hinglish. Synthetic demo household, no real health data.</p>
          {user && (
            <p className="mt-4 text-lg">
              This device is signed in as <strong>{user.displayName}</strong>.{" "}
              <Link className="font-semibold underline" href={user.role === "elder" ? "/elder" : "/caregiver"}>
                Continue
              </Link>
            </p>
          )}
        </div>
        <div className="phone-wrap" aria-hidden="true">
          <div className="phone">
            <div className="orb-stage" style={{ width: "9.5rem" }}>
              <div className="orb" data-state="idle"><div className="orb-fallback" style={{ width: "100%", height: "100%" }} /></div>
            </div>
            <div className="phone-greet" lang="te">నమస్కారం, అమ్మా</div>
            <div className="phone-talk" lang="te">మాట్లాడండి</div>
          </div>
        </div>
      </section>

      <section className="day" id="day" aria-labelledby="day-title">
        <div className="day-in">
          <h2 id="day-title">One ordinary day, told by her voice.</h2>
          <div className="moments">
            {MOMENTS.map((m) => (
              <div className="moment" key={m.time}>
                <time>{m.time}</time>
                <q>{m.said}</q>
                <p>{m.result}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="judge" id="judge" aria-labelledby="judge-title">
        <div className="judge-box">
          <div>
            <h2 id="judge-title">Judges: step into the household.</h2>
            <p className="mt-2 max-w-[46ch] opacity-90">One tap creates a private synthetic household that expires after 24 hours. You become the caregiver, then pair a phone as Lakshmi. No real health data.</p>
          </div>
          <StartDemoButton />
        </div>
      </section>

      <section className="pair-details" aria-labelledby="pair-heading">
        <h2 id="pair-heading" className="text-xl">Pair this device</h2>
        <p className="muted mb-3">Enter the one-time code shown on the caregiver&apos;s screen.</p>
        <PairForm />
      </section>

      <section className="pair-details">
        <details>
          <summary>Service status (for operators)</summary>
          <ul className="mt-3 flex flex-col gap-2">
            {PROVIDERS.map((p) => {
              const s = providers[p.key];
              return (
                <li key={p.key} data-testid={`provider-${p.key}`} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {p.name}
                    {llm.provider === p.key && <strong className="ml-2 text-sm muted">(in use)</strong>}
                  </span>
                  <span className={`chip ${s.verified ? "chip-ok" : s.configured ? "chip-warn" : "chip-bad"}`}>
                    {s.configured ? s.label : `${p.env} not set`}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="muted mt-3 text-sm">
            Voice needs Sarvam (listening), one conversation provider (Claude or Gemini; set LLM_PROVIDER to choose) and ElevenLabs for AVoiceAway&rsquo;s spoken voice (without it, Sarvam speaks). &ldquo;Configured&rdquo; only means a key is present; it is shown as verified after a signed-in device runs the connectivity check.
          </p>
        </details>
      </section>

      <footer className="fine">Self-reported, never verified. A hackathon prototype, not a medical or emergency service.</footer>
    </>
  );
}
