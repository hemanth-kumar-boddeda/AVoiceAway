// Renders docs/submission/deck/pitch-deck.html to docs/submission/AVoiceAway-pitch-deck.pdf with the installed browser. No network.
import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const b = await chromium.launch({ channel: "msedge" });
const p = await b.newPage();
await p.goto(pathToFileURL(resolve("docs/submission/deck/pitch-deck.html")).href);
await p.waitForLoadState("networkidle");
await p.evaluate(() => document.fonts.ready);
await p.pdf({ path: "docs/submission/AVoiceAway-pitch-deck.pdf", preferCSSPageSize: true, printBackground: true });
await b.close();
