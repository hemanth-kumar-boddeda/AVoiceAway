import Link from "next/link";
import { Icon } from "../ui/glyph";
import { PairForm } from "../ui/actions";

export const dynamic = "force-dynamic";

// Pairing has its own page: a family member opens it on the elder's phone (or their own) with the one-time code from the caregiver's screen.
export default function PairPage() {
  return (
    <main className="page pair-page">
      <header className="mb-5">
        <Link href="/" className="wordmark hit-link">AVoiceAway</Link>
      </header>
      <div className="pair-link-art" aria-hidden="true">
        <span><Icon name="device" size={34} /></span>
        <i />
        <span><Icon name="device" size={34} /></span>
      </div>
      <h1 className="page-title">Pair this phone</h1>
      <p className="muted mb-5 mt-2 max-w-[40ch]">Enter the one-time code from the family screen. It works once and expires soon.</p>
      <PairForm />
      <p className="mt-6">
        <Link className="quiet-link" href="/">Back to start</Link>
      </p>
    </main>
  );
}
