import Link from "next/link";
import { UNSET_ELDER_NAME } from "@/server/demo";
import { currentUser } from "@/server/http";
import { StartDemoButton } from "./ui/actions";
import { DemoStrip } from "./ui/demo-strip";
import { Icon } from "./ui/glyph";

export const dynamic = "force-dynamic";

const MOMENTS = [
  { time: "8:05 am", said: "Nenu morning BP tablet vesukunna.", result: "It asks once. Only after her yes is it noted, as something she said." },
  { time: "1:30 pm", said: "My grandson is coming on Sunday. Remember that.", result: "It asks before keeping it. She can hear it, change it, or ask it to forget." },
  { time: "9:12 pm", said: "Naaku chala bayam ga undi.", result: "It asks what she needs. If she asks, her family is alerted. It cannot call 112 for her." },
];

export default async function Home() {
  // The landing page must render even when the database is down.
  const user = await currentUser().catch(() => null);

  return (
    <>
      <DemoStrip />
      <header className="land-head">
        <span className="wordmark">AVoiceAway</span>
        <a className="btn-secondary" href="#start">Try the demo</a>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">
            <span>Miles apart.</span>
            <span>Still together.</span>
          </h1>
          <p className="lede mt-5">A voice your mother can simply talk to, and a calm, honest view for the family far away.</p>
          <div className="cta">
            <a className="btn-primary" href="#start">Start live experience</a>
            <Link className="quiet-link" href="/experience">Try interactive demo</Link>
          </div>
          <p className="eyebrow mt-3">Telugu · Hindi · English · Tenglish · Hinglish</p>
          {user && (
            <p className="mt-4 text-lg">
              This device is signed in as <strong>{user.displayName === UNSET_ELDER_NAME ? "the elder" : user.displayName}</strong>.{" "}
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
              Or open it on <a className="fine-link" href="https://youtu.be/2vrjKS6P-3w" target="_blank" rel="noreferrer">YouTube</a>.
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

      <section className="roles" id="start" aria-labelledby="start-title">
        <h2 id="start-title">Who is this phone for?</h2>
        <p className="muted">A private, synthetic household that expires in 24 hours. No real health data.</p>
        <div className="role-grid">
          <div className="role-panel">
            <Icon name="heart" size={32} />
            <h3>I am the family</h3>
            <p>Set up the household, then pair her phone.</p>
            <StartDemoButton />
          </div>
          <div className="role-panel">
            <Icon name="device" size={32} />
            <h3>I am setting up her phone</h3>
            <p>Enter the one-time code from the family screen.</p>
            <Link className="btn-primary" href="/pair" data-testid="pair-link">Pair a phone</Link>
          </div>
        </div>
      </section>

      <section className="day" id="privacy" aria-labelledby="privacy-title">
        <div className="day-in">
          <h2 id="privacy-title">Privacy and terms, in plain words.</h2>
          <div className="moments">
            <div className="moment">
              <time>Privacy</time>
              <p>The family sees nothing until the elder says yes. No raw audio is kept. The text of what is said is saved with the household and processed by outside speech and AI services. Please enter no real health details.</p>
            </div>
            <div className="moment">
              <time>Terms</time>
              <p>A hackathon prototype, not a medical device or an emergency service. It never diagnoses, never advises a dose and never calls 112. In an emergency, call 112 yourself.</p>
            </div>
            <div className="moment">
              <time>Open source</time>
              <p>
                Code, setup and limits:{" "}
                <a className="fine-link" href="https://github.com/hemanth-kumar-boddeda/AVoiceAway" target="_blank" rel="noreferrer">github.com/hemanth-kumar-boddeda/AVoiceAway</a>
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="fine">
        Self-reported, never verified. A hackathon prototype, not a medical or emergency service. ·{" "}
        <a className="fine-link" href="#privacy">Privacy and terms</a> ·{" "}
        <a className="fine-link" href="https://github.com/hemanth-kumar-boddeda/AVoiceAway" target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </>
  );
}
