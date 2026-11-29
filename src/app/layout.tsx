import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AVoiceAway: Miles apart. Still together.",
  description: "AVoiceAway. Voice-first family care. Prototype with synthetic demo data only.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#09090f", colorScheme: "dark light" };

// Runs before first paint so a saved "light" choice never flashes dark. Dark is the default.
const THEME_SCRIPT = `try{if(localStorage.getItem("saathi-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        <div role="note" className="px-4 py-1 text-center text-xs" style={{ background: "var(--note-bg)", color: "var(--note-ink)" }}>
          Hackathon prototype · synthetic demo data only · not a medical or emergency service
        </div>
        <main id="main" className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
