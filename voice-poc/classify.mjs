// Line-per-request bridge to the app's own safety rules, so the experiment cannot drift from them. Reads only these two files.
import { createInterface } from "node:readline";
import { detectUrgent, detectSuspectedUrgent, urgentReply } from "../src/server/voice/urgent.ts";
import { spokenNumbers } from "../src/server/voice/speech.ts";
import { detectSessionControl } from "../src/server/voice/session-control.ts";

for await (const line of createInterface({ input: process.stdin })) {
  const { text, language } = JSON.parse(line);
  const urgent = detectUrgent(text).urgent || detectSuspectedUrgent(text).suspected;
  console.log(JSON.stringify({ urgent, control: detectSessionControl(text), say: urgent ? urgentReply(language ?? null) : null, speech: urgent ? spokenNumbers(urgentReply(language ?? null), language ?? "en-IN") : null }));
}
