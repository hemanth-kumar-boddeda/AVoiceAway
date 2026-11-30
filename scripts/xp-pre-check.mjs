// SCREENSHOT FIXTURE ONLY (mock server): the stage before consent. Not real voice.
import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "msedge" });
const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
await p.goto("http://localhost:3101/experience");
await p.getByTestId("xp-start").click();
await p.waitForTimeout(4000);
await p.screenshot({ path: "docs/phase-reports/screens-final/xp/pre-consent-1366.png" });
await b.close();
