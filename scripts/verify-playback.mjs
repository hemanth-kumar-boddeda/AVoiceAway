// Real-browser playback check against the RUNNING Docker stack (real Gemini conversation, real ElevenLabs voice).
// A visible Edge window plays the reply through this computer's speakers. For each chosen voice it records whether the
// browser really started playing, how long that took, how much audio played, and that "Play again" costs no credits.
// It cannot judge how good the voice sounds. Typed input, synthetic household. Keys are never printed.
//   node scripts/verify-playback.mjs
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.AVOICEAWAY_URL ?? "http://127.0.0.1:3000";
const origin = { origin: BASE };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const credits = () => Number(execSync(`docker compose exec -T db psql -U avoiceaway -d avoiceaway -tA -c "select coalesce(max(count),0) from rate_limits where key='tts:eleven:total'"`).toString().trim() || 0);

const cases = [
  { voice: "female", style: "friend", say: "Good morning! I went for a nice walk today." },
  { voice: "male", style: "family", say: "ఈ రోజు పొద్దున్నే నడకకు వెళ్ళాను." },
  { voice: "male", style: "friend", say: "आज मैंने चाय पी और अखबार पढ़ा।" },
];

const browser = await chromium.launch({ channel: "msedge", headless: false });
const results = [];
for (const c of cases) {
  const ctx = await browser.newContext();
  for (;;) {
    const d = await ctx.request.post(`${BASE}/api/demo`, { headers: origin });
    if (d.status() === 201) break;
    if (d.status() !== 429) throw new Error(`demo ${d.status()}`);
    await sleep((Number(d.headers()["retry-after"] ?? 60) + 2) * 1000);
  }
  const { code } = await (await ctx.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elder = await browser.newContext();
  const epage = await elder.newPage();
  await ctx.close();
  const ectx = elder;
  await epage.addInitScript(() => {
    const Original = window.Audio;
    window.__audio = { playing: [], ended: 0, errors: [], maxTime: 0, duration: 0 };
    window.Audio = function (...a) {
      const el = new Original(...a);
      el.addEventListener("playing", () => { if (!el.src.startsWith("data:")) window.__audio.playing.push(performance.now()); });
      el.addEventListener("ended", () => { if (!el.src.startsWith("data:")) { window.__audio.ended++; window.__audio.duration = el.duration; } });
      el.addEventListener("error", () => window.__audio.errors.push(String(el.error?.message ?? el.error?.code)));
      el.addEventListener("timeupdate", () => { if (!el.src.startsWith("data:")) window.__audio.maxTime = Math.max(window.__audio.maxTime, el.currentTime); });
      return el;
    };
    window.Audio.prototype = Original.prototype;
  });
  await ectx.request.post(`${BASE}/api/pair`, { headers: origin, data: { code } });
  await ectx.request.post(`${BASE}/api/consents`, { headers: origin, data: { granted: true } });
  await ectx.request.post(`${BASE}/api/voice/preferences`, { headers: origin, data: { voice: c.voice, style: c.style } });

  await epage.goto(`${BASE}/elder`);
  const before = credits();
  const sentAt = Date.now();
  await epage.getByLabel("Or type a message").fill(c.say);
  await epage.getByRole("button", { name: "Send" }).click();
  let reply = null;
  for (let i = 0; i < 40 && !reply; i++) { await sleep(1000); reply = await epage.getByTestId("reply").innerText().catch(() => null); const e = await epage.getByTestId("voice-error").innerText().catch(() => null); if (e) { reply = `ERROR: ${e}`; } }
  const replyAt = Date.now();
  for (let i = 0; i < 40; i++) { const a = await epage.evaluate(() => window.__audio); if (a.ended >= 1 || a.errors.length) break; await sleep(500); }
  const first = await epage.evaluate(() => window.__audio);
  const afterFirst = credits();
  const note = await epage.getByTestId("speech-note").innerText().catch(() => null);

  // Play again: must play from the stored clip and cost nothing.
  let replay = null;
  if (first.ended >= 1) {
    await epage.getByTestId("replay").click();
    for (let i = 0; i < 40; i++) { const a = await epage.evaluate(() => window.__audio); if (a.ended >= 2 || a.errors.length) break; await sleep(500); }
    replay = await epage.evaluate(() => window.__audio);
  }
  const afterReplay = credits();
  const pass = first.ended >= 1 && first.errors.length === 0 && first.maxTime > 0.5 && !note && Boolean(replay && replay.ended >= 2) && afterReplay === afterFirst;
  const row = {
    voice: c.voice, style: c.style, typed: c.say, reply, replyReadyMs: replyAt - sentAt,
    played: first.ended >= 1, secondsPlayed: Number(first.maxTime.toFixed(2)), clipSeconds: Number((first.duration || 0).toFixed(2)), errors: first.errors, speechNote: note,
    creditsForThisReply: afterFirst - before, replayPlayed: Boolean(replay && replay.ended >= 2), creditsForReplay: afterReplay - afterFirst, pass,
  };
  results.push(row);
  console.log(JSON.stringify(row));
  await ectx.close();
}
await browser.close();
const failed = results.filter((r) => !r.pass).length;
writeFileSync("docs/phase-reports/phase-4-playback.json", JSON.stringify({ ranAt: new Date().toISOString(), method: "visible Edge window, Docker stack, real Gemini + ElevenLabs, typed input; audio played through the speakers; sound quality not judged by this script", results }, null, 2));
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
