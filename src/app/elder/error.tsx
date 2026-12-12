"use client";
import { Recovery } from "../ui/recovery";

// The elder layout (and its emergency bar) stays mounted around this, so the red 112 button remains on screen.
export default function ElderError({ reset }: { error: Error; reset: () => void }) {
  return <Recovery reset={reset} />;
}
