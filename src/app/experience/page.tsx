import type { Metadata } from "next";
import { ExperienceClient } from "./experience-client";

export const metadata: Metadata = { title: "AVoiceAway · Live experience", robots: { index: false } };
export const dynamic = "force-dynamic";

export default function ExperiencePage() {
  return <ExperienceClient />;
}
