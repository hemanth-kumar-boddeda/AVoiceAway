import Link from "next/link";
import { currentUser } from "@/server/http";
import { StartDemoButton } from "./ui/actions";
import { DemoStrip } from "./ui/demo-strip";

export const dynamic = "force-dynamic";

const MOMENTS = [
  { time: "8:05 am", said: "Nenu morning BP tablet vesukunna.", result: "AVoiceAway asks once. Only after her yes is it recorded, as something she said, never as proof." },
  { time: "1:30 pm", said: "My grandson is coming on Sunday. Remember that.", result: "It asks before keeping it. She can hear it, change it, or ask it to forget, by voice." },
  { time: "9:12 pm", said: "Naaku chala bayam ga undi.", result: "It asks what she needs. If she asks for help, her family is alerted, and it says plainly that it cannot call 112 for her." },
];

export default async function Home() {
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
            <a className="btn-secondary" href="#day">See a day in her life</a>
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
            <p className="mt-2 max-w-[46ch] opacity-90">Each path creates a private synthetic household that expires after 24 hours. You become the caregiver, then pair a phone as the elder. Start fresh to hear the spoken setup from an empty profile, or explore a sample family that is already set up. No real health data.</p>
          </div>
          <StartDemoButton />
        </div>
      </section>

      <section className="pair-details" aria-labelledby="pair-heading">
        <h2 id="pair-heading" className="text-xl">Already have a code?</h2>
        <p className="muted mb-3">A family member sets up the elder&apos;s phone with a one-time code from the caregiver&apos;s screen.</p>
        <Link className="btn-secondary" href="/pair" data-testid="pair-link">Pair a phone</Link>
      </section>

      <footer className="fine">Self-reported, never verified. A hackathon prototype, not a medical or emergency service.</footer>
    </>
  );
}
