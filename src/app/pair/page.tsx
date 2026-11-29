import Link from "next/link";
import { PairForm } from "../ui/actions";

export const dynamic = "force-dynamic";

// Pairing has its own page: a family member opens it on the elder's phone (or their own) with the one-time code from the caregiver's screen.
export default function PairPage() {
  return (
    <main className="page">
      <header className="mb-5 flex items-center justify-between gap-3">
        <Link href="/" className="wordmark">AVoiceAway</Link>
      </header>
      <h1 className="page-title">Pair this device</h1>
      <p className="muted mb-4 mt-2 max-w-[46ch]">On the caregiver&apos;s screen, choose &ldquo;Pair a phone&rdquo; and enter the one-time code here. The code works once and expires soon.</p>
      <PairForm />
      <p className="mt-6">
        <Link className="underline" href="/">Back to start</Link>
      </p>
    </main>
  );
}
