import Link from "next/link";
import { PresenterForm } from "./presenter-form";

export const dynamic = "force-dynamic";

// Presenter sign-in for the live demonstration. Not linked from any public screen; it is useless without PRESENTER_TOKEN.
export default function PresenterPage() {
  return (
    <main className="page">
      <header className="mb-5 flex items-center justify-between gap-3">
        <Link href="/" className="wordmark">AVoiceAway</Link>
      </header>
      <h1 className="page-title">Presenter</h1>
      <p className="muted mb-4 mt-2 max-w-[46ch]">For the person running the live demonstration. Signing in uses the speech reserved for the presenter, and lets households you then start from /experience ring the verified demonstration number.</p>
      <PresenterForm />
    </main>
  );
}
