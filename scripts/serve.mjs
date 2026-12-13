// Starts `next start` detached with exact env overrides. Node (unlike PowerShell or cmd) can pass a truly EMPTY variable, which is what stops
// Next from filling it in from .env. Usage: node scripts/serve.mjs <port> <dist> [--blank A,B] [--set K=V ...]
import { spawn } from "node:child_process";
const [port, dist, ...rest] = process.argv.slice(2);
const env = { ...process.env, PORT: port, NEXT_DIST_DIR: dist };
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === "--blank") for (const k of rest[++i].split(",")) env[k] = "";
  else if (rest[i] === "--set") { const [k, ...v] = rest[++i].split("="); env[k] = v.join("="); }
}
const c = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "start", "-p", port], { env, detached: true, stdio: "ignore", shell: process.platform === "win32" });
c.unref();
console.log(`started next on :${port} (${dist})`);
