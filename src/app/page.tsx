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

const HOW = [
  { title: "Start as the family", body: "Press Start a fresh experience below. You become the caregiver of a private synthetic household that expires in 24 hours." },
  { title: "Pair the elder's phone", body: "Create an elder code on the caregiver screen. On a phone or a private window, open Pair a phone and enter it." },
  { title: "Talk, don't type", body: "On the elder screen tap Talk once and speak in Telugu, Hindi, English, Tenglish or Hinglish. Allow the microphone when asked." },
  { title: "Watch the family view", body: "After the elder says yes to sharing, the caregiver screen updates with what she reported, and any alert she raised." },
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
            <a className="btn-primary" href="#judge">Start live experience</a>
            <Link className="btn-secondary" href="/experience">Try interactive demo</Link>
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

      <section className="day" id="walkthrough" aria-labelledby="walk-title">
        <div className="day-in">
          <details>
            <summary className="cursor-pointer text-lg font-semibold" id="walk-title">Watch the 3-minute walkthrough</summary>
            {/* Closed by default; the lazy frame loads only when opened. No autoplay, and the frame is never given the microphone. */}
            <div className="mt-4" style={{ position: "relative", width: "100%", maxWidth: 960, aspectRatio: "16 / 9" }}>
              <iframe
                src="https://www.youtube-nocookie.com/embed/2vrjKS6P-3w?rel=0"
                title="AVoiceAway walkthrough"
                loading="lazy"
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, borderRadius: 16 }}
              />
            </div>
            <p className="mt-2 muted">
              Or open it on <a className="underline" href="https://youtu.be/2vrjKS6P-3w" target="_blank" rel="noreferrer">YouTube</a>.
            </p>
          </details>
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

      <section className="day" id="how" aria-labelledby="how-title">
        <div className="day-in">
          <h2 id="how-title">How to use it, in four steps.</h2>
          <div className="moments">
            {HOW.map((s, i) => (
              <div className="moment" key={s.title}>
                <time>Step {i + 1}</time>
                <strong className="block text-lg">{s.title}</strong>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-4">
            Short on time? <Link className="font-semibold underline" href="/experience">Open the three-phone view</Link>: the elder, Care Intelligence and the family dashboard side by side on one synthetic household.
          </p>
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

      <section className="day" id="privacy" aria-labelledby="privacy-title">
        <div className="day-in">
          <h2 id="privacy-title">Privacy and terms, in plain words.</h2>
          <div className="moments">
            <div className="moment">
              <time>Privacy</time>
              <p>Every demo household is synthetic and private to your browser, and expires after 24 hours. The family sees nothing until the elder says yes. No raw audio is stored. Please do not enter real health details.</p>
            </div>
            <div className="moment">
              <time>Terms</time>
              <p>AVoiceAway is a hackathon prototype, not a medical device or an emergency service. It never diagnoses, never advises a dose and never calls 112. In an emergency, call 112 yourself. Voice use is rate-limited and capped per day.</p>
            </div>
            <div className="moment">
              <time>Open source</time>
              <p>
                Code, setup and limits:{" "}
                <a className="font-semibold underline" href="https://github.com/hemanth-kumar-boddeda/AVoiceAway" target="_blank" rel="noreferrer">github.com/hemanth-kumar-boddeda/AVoiceAway</a>
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="fine">
        Self-reported, never verified. A hackathon prototype, not a medical or emergency service. ·{" "}
        <a className="underline" href="#privacy">Privacy and terms</a> ·{" "}
        <a className="underline" href="https://github.com/hemanth-kumar-boddeda/AVoiceAway" target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </>
  );
}
