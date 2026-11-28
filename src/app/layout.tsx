import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Saathi — Always a voice away",
  description: "Voice-first care companion prototype. Synthetic demo data only.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div role="note" className="px-4 py-1.5 text-center text-sm" style={{ background: "#fdeccd", color: "#4a2c00" }}>
          Hackathon prototype · synthetic demo data only · not a medical or emergency service
        </div>
        <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
