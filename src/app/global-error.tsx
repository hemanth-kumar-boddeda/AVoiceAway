"use client";
import { Recovery } from "./ui/recovery";

// Replaces the root layout when it fails, so it brings its own html/body and no stylesheet.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>
        <Recovery reset={reset} plain />
      </body>
    </html>
  );
}
