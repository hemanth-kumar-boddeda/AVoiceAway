"use client";
import { Recovery } from "./ui/recovery";

export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return <Recovery reset={reset} />;
}
