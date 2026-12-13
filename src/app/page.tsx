import Link from "next/link";
import { UNSET_ELDER_NAME } from "@/server/demo";
import { currentUser } from "@/server/http";
import { DemoStrip } from "./ui/demo-strip";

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
    <div className="land">
      <DemoStrip />
      <header className="land-head">
        <span className="wordmark">AVoiceAway</span>
        <Link className="btn-secondary" href="/experience">Start live demo</Link>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">
            <span>Miles apart.</span>
            <span>Still together.</span>
          </h1>
          <p className="lede mt-5">Your mother just talks, in her own language. Her family far away sees what she chose to share, and is alerted the moment she says she needs help.</p>
          <div className="cta">
            <Link className="btn-primary" href="/experience">Start live demo</Link>
            <a className="quiet-link" href="#how">How it works</a>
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
          <div className="land-duo">
            <img className="land-art land-art-main" src="/illustrations/bite/amma-home.webp" alt="" width={560} height={560} />
            <img className="land-art land-art-side" src="/illustrations/bite/family-phone.webp" alt="" width={320} height={320} />
            <span className="land-tag">Connected</span>
          </div>
        </div>
      </section>

      <section className="day" id="problem" aria-labelledby="problem-title">
        <div className="day-in">
          <h2 id="problem-title">Calling every day is not care. It is worry.</h2>
          <div className="moments">
            <div className="moment">
              <time>The distance</time>
              <q>“Did you take your tablet?” “Yes, yes, I’m fine.”</q>
              <p>Families far away find out about a missed dose, a bad night or a fall hours too late, and only if they ask.</p>
            </div>
            <div className="moment">
              <time>The apps</time>
              <q>Tap, type, log in, remember a password.</q>
              <p>Most care apps expect typing and English. Your mother speaks Telugu, Hindi or a mix, and she is not going to learn another screen.</p>
            </div>
            <div className="moment">
              <time>The trust</time>
              <q>“I don’t want to be watched.”</q>
              <p>Monitoring that never asks her feels like surveillance. Care that she does not control is not care she will accept.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="day show" id="see" aria-labelledby="see-title">
        <div className="day-in">
          <h2 id="see-title">See it. Her phone. Their dashboard.</h2>
          <p className="show-lede">She taps once and talks. The family sees what she chose to share, the moment she shares it.</p>
          <img className="show-img" src="/illustrations/bite/showcase-mobile-screens.webp" alt="Five phone screens: Tap to talk, listening to her voice, today's updates, the family view, and the Send an alert screen." width={1774} height={887} loading="lazy" />
          <img className="show-img" src="/illustrations/bite/showcase-family-dashboard.webp" alt="Her phone beside the family dashboard on a laptop: medication reported, concern noted, quick actions." width={1672} height={941} loading="lazy" />
        </div>
      </section>

      <section className="day" id="how" aria-labelledby="how-title">
        <div className="day-in">
          <h2 id="how-title">She talks. The family knows. Only what she agreed to.</h2>
          <div className="moments">
            <div className="moment">
              <time>1 · She speaks</time>
              <p>One tap on Talk, then hands-free. She speaks Telugu, Hindi, English, or a mix of them.</p>
            </div>
            <div className="moment">
              <time>2 · It understands</time>
              <p>Speech becomes text, and an AI works out what she means. It never guesses a medicine, and it asks before it notes anything.</p>
            </div>
            <div className="moment">
              <time>3 · She confirms</time>
              <p>“Shall I note that you took your BP tablet?” Only her yes is recorded, as something she said, never as verified.</p>
            </div>
            <div className="moment">
              <time>4 · Family sees it</time>
              <p>Medicine reports and little moments appear on the family dashboard, but only after she has said yes to sharing.</p>
            </div>
            <div className="moment">
              <time>5 · Emergency</time>
              <p>Words like “chest pain” raise an alert at once. Her family is alerted and phoned, and she is told to call 112. It never claims to call emergency services itself.</p>
            </div>
          </div>
          <div className="cta mt-6">
            <Link className="btn-primary" href="/experience">Start live demo</Link>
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

      <section className="day" id="different" aria-labelledby="different-title">
        <div className="day-in">
          <h2 id="different-title">Why families trust it.</h2>
          <div className="moments">
            <div className="moment">
              <time>Her choice</time>
              <p>The family sees nothing until she says yes, and she can stop sharing at any time. Consent is a spoken yes, never an assumption.</p>
            </div>
            <div className="moment">
              <time>Honest</time>
              <p>What she says is recorded as self-reported, never as verified. It does not diagnose, never advises a dose, and says plainly that it cannot call 112 for her.</p>
            </div>
            <div className="moment">
              <time>Her language</time>
              <p>Telugu, Hindi, English, and the mix families really speak. No typing, no passwords, no new screen to learn.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="day" id="real" aria-labelledby="real-title">
        <div className="day-in">
          <h2 id="real-title">Real, not a mock-up.</h2>
          <div className="moments">
            <div className="moment">
              <time>Hears</time>
              <p>Live speech recognition for Indian languages, from a real microphone.</p>
            </div>
            <div className="moment">
              <time>Understands</time>
              <p>An AI model works out what she means and asks before it records anything.</p>
            </div>
            <div className="moment">
              <time>Answers</time>
              <p>A natural voice replies in her language, in the same breath.</p>
            </div>
            <div className="moment">
              <time>Tells the family</time>
              <p>The dashboard updates as it happens, and an emergency can raise a phone call to the family.</p>
            </div>
          </div>
          <div className="cta mt-6">
            <Link className="btn-primary" href="/experience">Start live demo</Link>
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
        <Link className="fine-link" href="/pair" data-testid="pair-link">Setting up her phone? Pair with a code</Link> ·{" "}
        <a className="fine-link" href="#privacy">Privacy and terms</a> ·{" "}
        <a className="fine-link" href="https://github.com/hemanth-kumar-boddeda/AVoiceAway" target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>
  );
}
