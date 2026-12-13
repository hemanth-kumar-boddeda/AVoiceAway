import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./design-system.css";
import "./bite.css";
import "./finale.css";
import { SwRegister } from "./ui/sw-register";

// "Neel & Haldi" design system: one family, Atkinson Hyperlegible Next (designed by the Braille Institute for low-vision readers), for
// every Latin line, and Noto Sans Telugu / Devanagari for the Indic scripts. Weight carries the hierarchy. The font files are committed in
// ./fonts (SIL Open Font License 1.1, licences alongside; Fontsource variable packages), so no build or visitor contacts Google.
const sans = localFont({ src: "./fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2", weight: "200 800", style: "normal", variable: "--font-sans", display: "swap" });
const telugu = localFont({ src: "./fonts/noto-sans-telugu-telugu-wght-normal.woff2", weight: "100 900", style: "normal", variable: "--font-telugu", display: "swap", preload: false });
const devanagari = localFont({ src: "./fonts/noto-sans-devanagari-devanagari-wght-normal.woff2", weight: "100 900", style: "normal", variable: "--font-devanagari", display: "swap", preload: false });

// Bite direction: Anton for the expressive display lines, Inter for interface text (both SIL OFL 1.1, committed in ./fonts like the others).
const display = localFont({ src: "./fonts/anton-latin-400-normal.woff2", weight: "400", style: "normal", variable: "--font-display", display: "swap" });
const inter = localFont({ src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", style: "normal", variable: "--font-ui", display: "swap" });

export const metadata: Metadata = {
  title: "AVoiceAway: Miles apart. Still together.",
  description: "AVoiceAway. Voice-first family care. Prototype with synthetic demo data only.",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "AVoiceAway", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FFCC00", colorScheme: "light dark" };

// Runs before first paint so a saved choice never flashes. With no saved choice ("System") the device's light or dark setting decides; dark shows the
// night-indigo surfaces, light shows daylight (data-elder="day" for the elder screens).
const THEME_SCRIPT = `try{var t=localStorage.getItem("avoiceaway-theme"),d=document.documentElement,dk=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);if(dk&&!/[?&]stage=1/.test(location.search))d.dataset.theme="dark";else d.dataset.elder="day"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${sans.variable} ${telugu.variable} ${devanagari.variable} ${display.variable} ${inter.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        <main id="main">{children}</main>
        <SwRegister />
      </body>
    </html>
  );
}
