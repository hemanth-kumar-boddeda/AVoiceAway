// Supervised PUBLIC judge demo: /experience reachable without a key, with everything else kept closed. One process owns the lifecycle.
//   start: stop the app -> start ngrok (it points at nothing yet) -> recreate the app with PUBLIC_DEMO=1, no access key, telephony and real
//          households forced OFF -> prove locally and through the public URL that /experience opens, that the operational, provider-check
//          and telephony routes do not exist for the public (404), and that care APIs refuse a visitor with no session (401/403)
//          -> only then write the public URL. A watchdog repeats the public checks and the container check every 5 s and kills ngrok on surprise.
//   stop (Ctrl+C or SIGTERM, or any failed check): kill ngrok FIRST, confirm it is gone, then return the app to localhost-only settings.
// Visitors get isolated synthetic households only (one fresh household per start, rate limited per network); speech and conversation
// budgets keep their daily caps. Telephony is off here on purpose: strangers must not be able to ring a real phone.
// Usage: node scripts/public-demo.mjs --out <url-file-outside-the-repo>
import { spawn, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const out = process.argv[process.argv.indexOf("--out") + 1];
if (!out || out.startsWith("--")) throw new Error("--out <file> is required");
const LOCAL = "http://localhost:3000";
const CF = process.argv.includes("--cloudflare"); // use cloudflared (trycloudflare.com) instead of ngrok
const CF_EXE = process.env.CLOUDFLARED_PATH || "cloudflared"; // path to the cloudflared binary; default: found on PATH
const IMAGE = CF ? "cloudflared.exe" : "ngrok.exe";
let ngrok = null;
let closing = false;

const OFF = { TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_FROM_NUMBER: "", TELEPHONY_ALLOW_SYNTHETIC: "", TELEPHONY_AUTHORIZED_NUMBERS: "", TWILIO_TWIML_MODE: "", REAL_HOUSEHOLDS_ENABLED: "", PUBLIC_BASE_URL: "", ACCESS_GATE_TOKEN: "" };
const compose = (extra) => spawnSync("docker", ["compose", "up", "-d", "app"], { env: { ...process.env, ...OFF, ...extra }, stdio: "ignore", shell: false });
const get = async (url, method = "GET") => (await fetch(url, { method, redirect: "manual", headers: { "ngrok-skip-browser-warning": "1" }, signal: AbortSignal.timeout(8000) })).status;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// What the running container really has (never printed): no gate, no synthetic calling, no real households, no Twilio number, PUBLIC_DEMO=1.
const containerState = () => spawnSync("docker", ["compose", "exec", "-T", "app", "sh", "-c", "echo $([ -n \"$ACCESS_GATE_TOKEN\" ] && echo gate)\\|$TELEPHONY_ALLOW_SYNTHETIC\\|$TELEPHONY_AUTHORIZED_NUMBERS\\|$REAL_HOUSEHOLDS_ENABLED\\|$TWILIO_FROM_NUMBER\\|$PUBLIC_DEMO"], { encoding: "utf8" }).stdout.trim();
const EXPECTED = "|||||1";
const CLOSED = ["/api/providers/verify", "/api/internal/tick", "/api/telephony/twiml", "/api/telephony/status"];
const NEEDS_SESSION = ["/api/experience/feed", "/api/alerts"]; // GET routes that read care data: no session must mean 401 or 403

async function checks(base) {
  if ((await get(`${base}/experience`)) !== 200) return "/experience did not open";
  for (const p of CLOSED) if ((await get(base + p)) !== 404) return `${p} is reachable (expected 404)`;
  for (const p of NEEDS_SESSION) {
    const s = await get(base + p);
    if (s !== 401 && s !== 403) return `${p} answered ${s} with no session (expected 401 or 403)`;
  }
  return null;
}

async function shutdown(reason) {
  if (closing) return;
  closing = true;
  console.log("closing:", reason);
  if (ngrok) ngrok.kill();
  spawnSync("taskkill", ["/IM", IMAGE, "/F"], { stdio: "ignore" });
  await sleep(2000);
  if (spawnSync("tasklist", ["/FI", `IMAGENAME eq ${IMAGE}`], { encoding: "utf8" }).stdout.includes(IMAGE)) {
    console.error(`${IMAGE} still running: left as is, kill it by hand`);
    process.exit(2);
  }
  compose({ PUBLIC_DEMO: "" }); // back to localhost-only defaults only after the tunnel is confirmed gone
  console.log("public tunnel closed, PUBLIC_DEMO off, telephony off, localhost only");
  process.exit(0);
}
process.on("SIGINT", () => shutdown("signal"));
process.on("SIGTERM", () => shutdown("signal"));

try {
  spawnSync("docker", ["compose", "stop", "app"], { stdio: "ignore" });
  let host = null;
  if (CF) {
    // Cloudflare quick tunnel: no account, no key. The address is printed on stderr.
    ngrok = spawn(CF_EXE, ["tunnel", "--url", LOCAL, "--no-autoupdate"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const seen = (b) => (host ??= String(b).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null);
    ngrok.stdout.on("data", seen);
    ngrok.stderr.on("data", seen);
    for (let i = 0; i < 40 && !host; i++) await sleep(1000);
    await sleep(8000); // the new address needs a few seconds before it resolves everywhere
  } else {
    ngrok = spawn("ngrok", ["http", "3000", "--log=stdout"], { stdio: "ignore", windowsHide: true });
    for (let i = 0; i < 30 && !host; i++) {
      await sleep(1000);
      const t = await fetch("http://127.0.0.1:4040/api/tunnels", { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
      host = t?.tunnels?.find((x) => x.public_url?.startsWith("https://"))?.public_url ?? null;
    }
  }
  if (!host) throw new Error("no tunnel url");
  const idle = await get(host).catch(() => 0);
  if (idle >= 200 && idle < 400) throw new Error("tunnel answered before the app was up");

  compose({ PUBLIC_DEMO: "1" });
  for (let i = 0; i < 40 && (await get(LOCAL).catch(() => 0)) === 0; i++) await sleep(1000);
  if (containerState() !== EXPECTED) throw new Error("container settings are not exactly public-demo, no gate, telephony off, real households off");
  const local = await checks(LOCAL);
  if (local) throw new Error("local: " + local);
  const pub = await checks(host);
  if (pub) throw new Error("PUBLIC: " + pub);
  writeFileSync(out, `${host}/experience\n`);
  console.log("public demo up and verified from the public address; URL written to the --out file");
  let blips = 0; // a network timeout is not a security failure: close only after 3 in a row
  for (;;) {
    await sleep(5000);
    const why = await checks(host).catch(() => "public check failed");
    blips = why === "public check failed" ? blips + 1 : 0;
    if (why === "public check failed" && blips < 3) continue;
    if (why && !/did not open/.test(why)) await shutdown(`watchdog: ${why}`);
    if (containerState() !== EXPECTED && (await get(LOCAL).catch(() => 0)) !== 0) await shutdown("container settings changed");
    if (ngrok.exitCode !== null) await shutdown("ngrok exited");
  }
} catch (e) {
  await shutdown(String(e.message ?? e));
}
