// Supervised, gated tunnel for physical-phone tests. One process owns the whole lifecycle so the app can never be public while the
// access gate is off, and no configuration change ever happens behind an open tunnel:
//   start: stop the app -> start ngrok (it points at nothing yet: 502 = closed) -> recreate the app with a new random gate key, the
//          public address and the telephony settings chosen below -> prove locally and from the container that the gate, synthetic-only
//          mode and the telephony allow-list are exactly as intended -> prove THROUGH the public URL that no key gets 401 and the key
//          works -> only then write the links file.
//          A watchdog repeats the public no-key check and the container check every 5 s and kills ngrok on any surprise.
//   stop (Ctrl+C or SIGTERM, or any failed check): kill ngrok FIRST, confirm it is gone, only then turn the gate off and telephony off.
// Usage: node scripts/tunnel.mjs --out <links-file-outside-the-repo> [--telephony] [--cloudflare]
//   --telephony: one authorized demo number (TEST_CAREGIVER_PHONE in .env) may be rung by a synthetic household with the Twilio settings
//   from .env. Without it, telephony and real households are forced off. The token is never printed; it goes only to the --out file.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const out = process.argv[process.argv.indexOf("--out") + 1];
if (!out || out.startsWith("--")) throw new Error("--out <file> is required");
const telephony = process.argv.includes("--telephony");
if (telephony) process.loadEnvFile(".env");
const LOCAL = "http://localhost:3000";
const CF = process.argv.includes("--cloudflare"); // Cloudflare quick tunnel (trycloudflare.com) instead of ngrok, for networks that block ngrok
const IMAGE = CF ? "cloudflared.exe" : "ngrok.exe";
const token = randomBytes(24).toString("hex");
let ngrok = null;
let closing = false;
let expected = "";

const OFF = { TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_FROM_NUMBER: "", TELEPHONY_ALLOW_SYNTHETIC: "", TELEPHONY_AUTHORIZED_NUMBERS: "", TWILIO_TWIML_MODE: "", REAL_HOUSEHOLDS_ENABLED: "", PUBLIC_BASE_URL: "" };
const compose = (extra) => spawnSync("docker", ["compose", "up", "-d", "app"], { env: { ...process.env, ...OFF, ...extra }, stdio: "ignore", shell: false });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A network error (new address still resolving, a blip) is retried; any real HTTP answer is returned at once.
const status = async (url, tries = 5) => {
  for (let i = 1; ; i++) {
    try {
      return (await fetch(url, { redirect: "manual", headers: { "ngrok-skip-browser-warning": "1" }, signal: AbortSignal.timeout(8000) })).status;
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(3000);
    }
  }
};
// What the running container really has, read from inside it (never printed).
const containerState = () => spawnSync("docker", ["compose", "exec", "-T", "app", "sh", "-c", "echo $([ -n \"$ACCESS_GATE_TOKEN\" ] && echo gate)\\|$TELEPHONY_ALLOW_SYNTHETIC\\|$TELEPHONY_AUTHORIZED_NUMBERS\\|$REAL_HOUSEHOLDS_ENABLED\\|$TWILIO_FROM_NUMBER"], { encoding: "utf8" }).stdout.trim();

async function shutdown(reason) {
  if (closing) return;
  closing = true;
  console.log("closing:", reason);
  if (ngrok) ngrok.kill();
  spawnSync("taskkill", ["/IM", IMAGE, "/F"], { stdio: "ignore" });
  await sleep(2000);
  const still = spawnSync("tasklist", ["/FI", `IMAGENAME eq ${IMAGE}`], { encoding: "utf8" }).stdout.includes(IMAGE);
  if (still) {
    console.error(`${IMAGE} still running: gate left ON`);
    process.exit(2);
  }
  compose({ ACCESS_GATE_TOKEN: "" }); // gate and telephony off only after the tunnel is confirmed gone
  console.log("tunnel closed, gate off, telephony off, localhost only");
  process.exit(0);
}
process.on("SIGINT", () => shutdown("signal"));
process.on("SIGTERM", () => shutdown("signal"));

try {
  if (telephony) {
    const need = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "TEST_CAREGIVER_PHONE"].filter((k) => !process.env[k]);
    if (need.length) throw new Error(`--telephony needs ${need.join(", ")} in .env`);
  }
  // 1. Nothing is listening behind the tunnel while its address is created.
  spawnSync("docker", ["compose", "stop", "app"], { stdio: "ignore" });
  let host = null;
  if (CF) {
    ngrok = spawn("C:/Users/RATNAM/cloudflared-tool/cloudflared.exe", ["tunnel", "--url", LOCAL, "--no-autoupdate"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const seen = (b) => (host ??= String(b).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null);
    ngrok.stdout.on("data", seen);
    ngrok.stderr.on("data", seen);
    for (let i = 0; i < 40 && !host; i++) await sleep(1000);
    await sleep(8000); // the new address needs a few seconds before it resolves
  } else {
    ngrok = spawn("ngrok", ["http", "3000", "--log=stdout"], { stdio: "ignore", windowsHide: true });
    for (let i = 0; i < 30 && !host; i++) {
      await sleep(1000);
      const t = await fetch("http://127.0.0.1:4040/api/tunnels", { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
      host = t?.tunnels?.find((x) => x.public_url?.startsWith("https://"))?.public_url ?? null;
    }
  }
  if (!host) throw new Error("no tunnel url");
  const idle = await status(host).catch(() => 0);
  if (idle >= 200 && idle < 400) throw new Error("tunnel answered before the app was up");

  // 2. The app comes back with the gate on and exactly the intended telephony settings.
  const tel = telephony
    ? { TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER, TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: process.env.TEST_CAREGIVER_PHONE, TWILIO_TWIML_MODE: "url" }
    : {};
  compose({ ACCESS_GATE_TOKEN: token, PUBLIC_BASE_URL: host, ...tel });
  for (let i = 0; i < 40 && (await status(LOCAL).catch(() => 0)) === 0; i++) await sleep(1000);
  if ((await status(LOCAL)) !== 401) throw new Error("local gate not enforcing 401 without the key");
  if ((await status(`${LOCAL}/?k=${token}`)) >= 400) throw new Error("local gate rejects the right key");
  expected = telephony ? `gate|1|${process.env.TEST_CAREGIVER_PHONE}||${process.env.TWILIO_FROM_NUMBER}` : "gate||||";
  if (containerState() !== expected) throw new Error("container settings are not exactly the intended gate, synthetic-only and telephony settings");

  // 3. The public address, from outside.
  if ((await status(host)) !== 401) throw new Error("PUBLIC url answered without the key");
  if ((await status(`${host}/?k=${token}`)) >= 400) throw new Error("public url rejects the right key");
  // Twilio's callbacks must reach their own routes but nothing else: an unsigned call is refused, not allowed through.
  // Each of the four callbacks must refuse an unsigned, untokened request on its own (403), not merely sit behind the gate.
  const probe = (p, method) => fetch(`${host}/api/telephony/${p}?n=00000000-0000-4000-8000-000000000000`, { method, ...(method === "POST" ? { headers: { "content-type": "application/x-www-form-urlencoded", "ngrok-skip-browser-warning": "1" }, body: "Digits=1&CallStatus=completed" } : { headers: { "ngrok-skip-browser-warning": "1" } }), signal: AbortSignal.timeout(8000) }).then((r) => r.status).catch(() => 0);
  const results = { twiml: await probe("twiml", "POST"), gather: await probe("gather", "POST"), status: await probe("status", "POST"), audio: await probe("audio", "GET") };
  for (const [name, code] of Object.entries(results)) if (code !== 403) throw new Error(`telephony callback ${name} answered ${code} to an unauthenticated request (expected 403)`);
  writeFileSync(out, `laptop=${LOCAL}/?k=${token}\nphone=${host}/pair?k=${token}\nstage=${host}/experience?k=${token}\nhost=${host}\n`);
  console.log(`tunnel up and verified from outside${telephony ? " (telephony: one authorized number)" : ""}; links written to the --out file`);
  for (;;) {
    await sleep(5000);
    const s = await status(host).catch(() => 0); // 0 = network timeout: tolerated, only a non-401 answer closes the tunnel
    if (s !== 401 && s !== 0 && s !== 502 && s !== 503 && s !== 504) await shutdown(`watchdog saw ${s} without the key`);
    if (containerState() !== expected && (await status(LOCAL).catch(() => 0)) !== 0) await shutdown("container settings changed");
    if (ngrok.exitCode !== null) await shutdown("ngrok exited");
  }
} catch (e) {
  await shutdown(String(e.message ?? e));
}
