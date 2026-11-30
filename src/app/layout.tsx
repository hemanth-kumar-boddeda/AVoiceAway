import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans, Noto_Sans_Devanagari, Noto_Sans_Telugu } from "next/font/google";
import "./globals.css";

// Concept A (Ivory Hearth): Bricolage Grotesque for headlines, Instrument Sans for text, Noto for Telugu and Devanagari. Fonts are fetched at build time
// and served from this app, so no request goes to Google when someone uses it.
const serif = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-serif", display: "swap", axes: ["opsz"] });
const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const telugu = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-telugu", display: "swap", preload: false });
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "AVoiceAway: Miles apart. Still together.",
  description: "AVoiceAway. Voice-first family care. Prototype with synthetic demo data only.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FBF5EA", colorScheme: "light dark" };

// Runs before first paint so a saved "dark" choice never flashes ivory. Ivory (light) is the default; dark is an optional night mode.
const THEME_SCRIPT = `try{if(localStorage.getItem("avoiceaway-theme")==="dark"&&!/[?&]stage=1/.test(location.search))document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${serif.variable} ${sans.variable} ${telugu.variable} ${devanagari.variable}`}>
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
