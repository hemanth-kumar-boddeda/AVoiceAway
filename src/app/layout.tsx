import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./design-system.css";

// "Neel & Haldi" design system: one family, Atkinson Hyperlegible Next (designed by the Braille Institute for low-vision readers), for
// every Latin line, and Noto Sans Telugu / Devanagari for the Indic scripts. Weight carries the hierarchy. The font files are committed in
// ./fonts (SIL Open Font License 1.1, licences alongside; Fontsource variable packages), so no build or visitor contacts Google.
const sans = localFont({ src: "./fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2", weight: "200 800", style: "normal", variable: "--font-sans", display: "swap" });
const telugu = localFont({ src: "./fonts/noto-sans-telugu-telugu-wght-normal.woff2", weight: "100 900", style: "normal", variable: "--font-telugu", display: "swap", preload: false });
const devanagari = localFont({ src: "./fonts/noto-sans-devanagari-devanagari-wght-normal.woff2", weight: "100 900", style: "normal", variable: "--font-devanagari", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "AVoiceAway: Miles apart. Still together.",
  description: "AVoiceAway. Voice-first family care. Prototype with synthetic demo data only.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0F1535", colorScheme: "light dark" };

// Runs before first paint so a saved choice never flashes. The family screens default to daylight; the elder's screens default to the
// night-indigo voice surface, and switch to daylight only when "Light" was chosen on this device (data-elder="day").
const THEME_SCRIPT = `try{var t=localStorage.getItem("avoiceaway-theme"),d=document.documentElement;if(t==="dark"&&!/[?&]stage=1/.test(location.search))d.dataset.theme="dark";if(t==="light")d.dataset.elder="day"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${sans.variable} ${telugu.variable} ${devanagari.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
