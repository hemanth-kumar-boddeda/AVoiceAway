// Fresh synthetic household for a human acceptance run. Calls ONLY this app's own API (no provider, no SMS, no call).
// Usage: node scripts/acceptance-setup.mjs [baseUrl]   (default http://localhost:3400)
// Prints two single-use pairing codes (valid 15 minutes): one for the caregiver browser, one for the elder phone/browser.
const base = (process.argv[2] ?? "http://localhost:3400").replace(/\/$/, "");
const origin = { origin: base, "content-type": "application/json" };
const health = await fetch(`${base}/api/health`).then((r) => r.json()).catch(() => null);
if (!health) (console.error(`FAIL: nothing answers at ${base}. Start the app first (see docs/final/HUMAN_ACCEPTANCE_RUN.md).`), process.exit(1));
const demo = await fetch(`${base}/api/demo`, { method: "POST", headers: origin, body: JSON.stringify({ kind: "fresh" }) });
if (demo.status !== 201) (console.error(`FAIL: could not create the synthetic household (${demo.status}) ${await demo.text()}`), process.exit(1));
const cookie = demo.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const invite = async (role) => (await (await fetch(`${base}/api/invites`, { method: "POST", headers: { ...origin, cookie }, body: JSON.stringify({ role }) })).json()).code;
const [caregiver, elder] = [await invite("caregiver"), await invite("elder")];
console.log(`Fresh synthetic household created (synthetic data only). Codes are single-use and expire in 15 minutes.

  Caregiver browser (profile 1):  ${base}/pair   code: ${caregiver}   then it lands on ${base}/caregiver
  Elder phone/browser (profile 2): ${base}/pair   code: ${elder}   then it lands on ${base}/elder
  Health: ${base}/api/health`);
