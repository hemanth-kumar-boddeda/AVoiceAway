// Recording-day preflight. Read-only: prints PASS/WARN/FAIL lines, never a secret (keys are shown only as set/not set,
// the authorized number only as its last 4 digits). Usage: node scripts/preflight.mjs [--links <links-file>]
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

const sh = (c) => { try { return execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };
const out = [];
const line = (lvl, msg) => { out.push(lvl); console.log(`${lvl.padEnd(4)} ${msg}`); };

// 1. app health
const health = await fetch("http://localhost:3000/api/health", { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => null);
health ? line("PASS", "app answers on localhost:3000") : line("FAIL", "app does not answer on localhost:3000");

// 2. provider keys (booleans only) and gate/telephony state, read from the running container
const env = sh(`docker compose exec -T app sh -c "printenv"`) ?? "";
const get = (k) => (env.split("\n").find((l) => l.startsWith(`${k}=`)) ?? "").slice(k.length + 1);
for (const k of ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"]) line(get(k) ? "PASS" : "WARN", `${k} ${get(k) ? "set" : "not set"}`);
const gate = Boolean(get("ACCESS_GATE_TOKEN"));
const tel = Boolean(get("TWILIO_ACCOUNT_SID") && get("TWILIO_AUTH_TOKEN") && get("TWILIO_FROM_NUMBER"));
const nums = get("TELEPHONY_AUTHORIZED_NUMBERS").split(",").map((x) => x.trim()).filter(Boolean);
line("INFO", `access gate ${gate ? "ON" : "off"}; telephony ${tel ? "ON" : "off"}; authorized numbers: ${nums.length ? nums.map((n) => "…" + n.slice(-4)).join(", ") : "none"}`);
if (tel && nums.length !== 1) line("FAIL", "telephony is on but there is not exactly one authorized number");
if (tel && !gate) line("FAIL", "telephony is on without the access gate");
if (gate !== tel) line("WARN", "gate and telephony differ: expected both on while tunnelling, both off otherwise");

// 3. speech budget against its caps
const cap = (k, d) => Number(get(k) || d);
const caps = { "speech:stt:day": cap("STT_SECONDS_PER_DAY", 900), "speech:stt:total": cap("STT_SECONDS_TOTAL", 3600), "speech:tts:day": cap("TTS_CHARS_PER_DAY", 3000), "speech:tts:total": cap("TTS_CHARS_TOTAL", 6000) };
const rows = sh(`docker compose exec -T db psql -U avoiceaway -d avoiceaway -At -F "|" -c "select key, count from rate_limits where key like 'speech:%'"`);
if (rows === null) line("FAIL", "cannot read the speech counters");
else {
  const used = Object.fromEntries(rows.split("\n").filter(Boolean).map((r) => r.split("|")).map(([k, v]) => [k, Number(v)]));
  for (const [k, c] of Object.entries(caps)) {
    const u = used[k] ?? 0;
    line(u >= c ? "FAIL" : u > c * 0.8 ? "WARN" : "PASS", `${k} ${u}/${c} (${Math.max(c - u, 0)} left)`);
  }
}

// 4. tunnel and links file
const ng = await fetch("http://127.0.0.1:4040/api/tunnels", { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch(() => null);
line("INFO", ng?.tunnels?.length ? "ngrok tunnel is running" : "no tunnel running");
const li = process.argv.indexOf("--links");
if (li > 0) line(existsSync(process.argv[li + 1]) ? "PASS" : "WARN", "links file " + (existsSync(process.argv[li + 1]) ? "present" : "missing"));

console.log(out.includes("FAIL") ? "\nRESULT: NOT READY" : "\nRESULT: ready (review any WARN lines)");
process.exit(out.includes("FAIL") ? 1 : 0);
