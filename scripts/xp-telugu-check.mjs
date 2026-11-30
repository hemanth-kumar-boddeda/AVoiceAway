// SCREENSHOT FIXTURE ONLY: injects a long Telugu caption into the elder iframe on the mock server to check layout. Not real voice.
import postgres from "postgres";
import { chromium } from "@playwright/test";
const sql = postgres("postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e");
const b = await chromium.launch({ channel: "msedge" });
const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
await p.goto("http://localhost:3101/experience");
await p.getByTestId("xp-start").click();
await p.waitForTimeout(2500);
const [el] = await sql`select id from users where role='elder' order by created_at desc limit 1`;
await sql`update users set preferred_name='సుబ్బారావు', age_years=72, preferred_language='te-IN', voice_onboarding=${sql.json({ step: "name" })} where id=${el.id}`;
await p.waitForTimeout(3500);
const f = p.frameLocator('iframe[data-testid="frame-elder"]');
await f.locator(".center").evaluate((c) => {
  const d = document.createElement("div");
  d.className = "exchange"; d.setAttribute("data-testid", "exchange");
  d.innerHTML = '<div class="ex-said"><p>నాన్నగారు అంది.</p></div><p lang="te" data-testid="reply">సరే, మిమ్మల్ని నాన్నగారు అని పిలుస్తాను. మీ వయసు ఎంత అని చెప్పగలరా? నెమ్మదిగా చెప్పండి, నేను వింటున్నాను.</p>';
  c.appendChild(d);
});
await p.waitForTimeout(800);
await p.screenshot({ path: "docs/phase-reports/screens-final/xp/telugu-check-1366.png" });
await b.close(); await sql.end();
