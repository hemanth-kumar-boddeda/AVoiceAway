// Supervised, gated tunnel for physical-phone tests. One process owns the whole lifecycle so the app can never be public while the
// access gate is off:
//   start: new random token -> recreate the app with the gate on -> prove locally that a request without the key gets 401 ->
//          start ngrok -> prove THROUGH the public URL that no key gets 401 and the key works -> only then write the links file.
//          A watchdog repeats the public no-key check every 15 s and kills ngrok on any answer other than 401.
//   stop (Ctrl+C or SIGTERM, or any failed check): kill ngrok FIRST, confirm it is gone, only then turn the gate off.
// Usage: node scripts/tunnel.mjs --out <links-file-outside-the-repo>
// The token is never printed; it is written only to the links file given by --out.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const out = process.argv[process.argv.indexOf("--out") + 1];
if (!out || out.startsWith("--")) throw new Error("--out <file> is required");
const LOCAL = "http://localhost:3000";
const token = randomBytes(24).toString("hex");
let ngrok = null;
let closing = false;

const compose = (gate) => spawnSync("docker", ["compose", "up", "-d", "app"], { env: { ...process.env, ACCESS_GATE_TOKEN: gate, TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_FROM_NUMBER: "", TELEPHONY_ALLOW_SYNTHETIC: "", REAL_HOUSEHOLDS_ENABLED: "" }, stdio: "ignore", shell: false });
const status = async (url) => (await fetch(url, { redirect: "manual", headers: { "ngrok-skip-browser-warning": "1" }, signal: AbortSignal.timeout(8000) })).status;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shutdown(reason) {
  if (closing) return;
  closing = true;
  console.log("closing:", reason);
  if (ngrok) ngrok.kill();
  spawnSync("taskkill", ["/IM", "ngrok.exe", "/F"], { stdio: "ignore" });
  await sleep(2000);
  const still = spawnSync("tasklist", ["/FI", "IMAGENAME eq ngrok.exe"], { encoding: "utf8" }).stdout.includes("ngrok.exe");
  if (still) {
    console.error("ngrok still running: gate left ON");
    process.exit(2);
  }
  compose(""); // gate off only after the tunnel is confirmed gone
  console.log("tunnel closed, gate off, localhost only");
  process.exit(0);
}
process.on("SIGINT", () => shutdown("signal"));
process.on("SIGTERM", () => shutdown("signal"));

try {
  compose(token);
  for (let i = 0; i < 30 && (await status(LOCAL).catch(() => 0)) === 0; i++) await sleep(1000);
  if ((await status(LOCAL)) !== 401) throw new Error("local gate not enforcing 401 without the key");
  if ((await status(`${LOCAL}/?k=${token}`)) >= 400) throw new Error("local gate rejects the right key");

  const live = spawnSync("docker", ["compose", "exec", "-T", "app", "sh", "-c", "echo $TWILIO_ACCOUNT_SID$TWILIO_AUTH_TOKEN$TWILIO_FROM_NUMBER$TELEPHONY_ALLOW_SYNTHETIC$REAL_HOUSEHOLDS_ENABLED"], { encoding: "utf8" }).stdout.trim();
  if (live) throw new Error("telephony or real households are enabled in the container");

  ngrok = spawn("ngrok", ["http", "3000", "--log=stdout"], { stdio: "ignore", windowsHide: true });
  let host = null;
  for (let i = 0; i < 30 && !host; i++) {
    await sleep(1000);
    const t = await fetch("http://127.0.0.1:4040/api/tunnels", { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
    host = t?.tunnels?.find((x) => x.public_url?.startsWith("https://"))?.public_url ?? null;
  }
  if (!host) throw new Error("no tunnel url");
  if ((await status(host)) !== 401) throw new Error("PUBLIC url answered without the key");
  if ((await status(`${host}/?k=${token}`)) >= 400) throw new Error("public url rejects the right key");
  writeFileSync(out, `laptop=${LOCAL}/?k=${token}\nphone=${host}/pair?k=${token}\nhost=${host}\n`);
  console.log("tunnel up and verified from outside; links written to the --out file");
  for (;;) {
    await sleep(15000);
    const s = await status(host).catch(() => 0);
    if (s !== 401 && s !== 0) await shutdown(`watchdog saw ${s} without the key`);
    if (ngrok.exitCode !== null) await shutdown("ngrok exited");
  }
} catch (e) {
  await shutdown(String(e.message ?? e));
}
