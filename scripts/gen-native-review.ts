// Regenerates sections 1 and 2 of docs/phase-reports/native-review-all.md from the live onboarding strings (the rest of the sheet is untouched).
// Usage: npx tsx scripts/gen-native-review.ts
import { readFileSync, writeFileSync } from "node:fs";
import { FINISH, promptFor, type ObStep } from "../src/server/voice/onboarding";
import { inVoice } from "../src/server/voice/voice-grammar";

const L = ["te-IN", "hi-IN", "en-IN"] as const;
const draft = { name: "‹name›", med: "‹medicine›", text: "‹words›" };
const STEPS: [ObStep, string][] = [
  ["language", "language"], ["name", "name"], ["age", "age"], ["address", "address"], ["voice", "voice"], ["meds", "meds"], ["meds_more", "meds_more"],
  ["people", "people"], ["interest", "interest"], ["routine", "routine"], ["family", "family"], ["sharing", "sharing"], ["name_confirm", "name_confirm"],
  ["meds_slot", "meds_slot"], ["people_confirm", "people_confirm (first time)"], ["interest_confirm", "interest_confirm"], ["routine_confirm", "routine_confirm"],
];
let s1 = "## 1. Spoken onboarding (fresh start)\n\n";
for (const [step, title] of STEPS) {
  s1 += `### ${title}\n`;
  for (const l of L) s1 += `- ${l}: ${promptFor(step, l, draft)}\n`;
  if (step === "sharing") for (const l of ["hi-IN"] as const) { const m = inVoice(promptFor(step, l, draft), l, "male"); if (m !== promptFor(step, l, draft)) s1 += `- ${l} (man's voice): ${m}\n`; }
  s1 += "\n";
}
let s2 = "## 2. Finishing setup\n\n";
for (const [shared, title] of [[true, "finish, sharing yes"], [false, "finish, sharing no"]] as const) {
  s2 += `### ${title}\n`;
  for (const l of L) s2 += `- ${l}: ${FINISH(l, shared)}\n`;
  s2 += "\n";
}
const p = "docs/phase-reports/native-review-all.md";
const old = readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const a = old.indexOf("## 1. Spoken onboarding");
const b = old.indexOf("## 3. ");
writeFileSync(p, old.slice(0, a) + s1 + s2 + old.slice(b));
console.log("regenerated sections 1-2");
