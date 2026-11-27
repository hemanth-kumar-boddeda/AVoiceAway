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
        <div role="note" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
          Hackathon prototype · synthetic demo data only · not a medical or emergency service
        </div>
        <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
