import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as setupRoute } from "@/app/api/elder/setup/route";
import { GET as proactiveRoute } from "@/app/api/proactive/route";
import { GET as preferencesRoute } from "@/app/api/voice/preferences/route";
import { POST as turnRoute } from "@/app/api/voice/turn/route";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDashboard } from "@/server/care/dashboard";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

// The Pipecat care mode against the real routes, engine and database. Only the model and the speech engines are doubles.
// Needs `uv` and voice-poc's environment; skipped unless asked for:  PIPECAT_BRIDGE=1 npm run test:integration -- pipecat

vi.mock("@/server/providers", async (original) => ({
  ...(await original<typeof import("@/server/providers")>()),
  requireConfigured: () => {},
  getProviders: () => ({
    stt: { transcribe: async () => { throw new Error("care mode sends text"); } },
    tts: { speak: async () => { throw new Error("care mode speaks itself"); } },
    chat: {
      reply: async (input: { messages: { content: string }[] }) => {
        const last = input.messages.at(-1)!.content;
        const family = /my (daughter|son) is (\w+)/.exec(last);
        if (family) return JSON.stringify({ op: "remember", kind: "family", label: family[1], value: `My ${family[1]} is ${family[2]}` });
        const care = /BP tablet/.test(last) ? { action: "report_medication", medication: "BP tablet", status: "taken" } : undefined;
        return JSON.stringify({ mode: "continue", emotion: "warm", text: "Okay.", ...(care ? { care } : {}) });
      },
    },
  }),
}));

withCleanDatabase();

const ROUTES: Record<string, (req: NextRequest, ctx: never) => Promise<Response>> = {
  "POST /api/voice/turn": turnRoute,
  "GET /api/voice/preferences": preferencesRoute,
  "GET /api/elder/setup": setupRoute,
  "GET /api/proactive": proactiveRoute,
};
let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const handler = ROUTES[`${req.method} ${req.url}`];
    if (!handler) return void res.writeHead(404).end();
    const out = await handler(new NextRequest(`${base}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined }), {} as never);
    res.writeHead(out.status, { "content-type": "application/json" }).end(await out.text());
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

type Run = { steps: { said: string; heard: string[] }[]; events: { event: string; [k: string]: unknown }[] };
const talk = (token: string, steps: [string, number][]) =>
  new Promise<Run>((done, fail) => {
    const child = execFile("uv", ["run", "python", "tests/e2e_driver.py", base, `avoiceaway_session_elder=${token}`], { cwd: "voice-poc", encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" }, timeout: 90_000 }, (err, stdout, stderr) =>
      err ? fail(new Error(stderr.slice(-2000))) : done(JSON.parse(stdout.trim().split("\n").at(-1)!)),
    );
    child.stdin!.end(JSON.stringify(steps));
  });

async function household() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const phone = await redeemInvite({ code, deviceLabel: "phone" });
  const elder = (await resolveSession(phone.token))!;
  await setConsent(elder, true);
  await getDb().update(schema.users).set({ preferredLanguage: "en-IN", onboardedAt: new Date() }).where(eq(schema.users.id, elder.userId));
  return { caregiver, elder, token: phone.token };
}
const db = () => getDb();

describe.skipIf(!process.env.PIPECAT_BRIDGE)("Pipecat care mode end to end", () => {
  it("records only after a heard yes, keeps memory, alerts once, syncs the family screen and stays in its household", { timeout: 120_000 }, async () => {
    const home = await household();
    const other = await household();
    const before = await getDashboard(home.caregiver);

    const run = await talk(home.token, [
      ["I took my BP tablet this morning", 4],
      ["yes", 4],
      ["remember that my daughter is Priya", 4],
      ["yes", 4],
      ["remember that my son is Ravi", 0.9], // the question starts playing
      ["stop", 2], // and is cut off
      ["yes", 4], // so this yes must not authorise it
      ["speak slower", 4],
      ["I have chest pain", 3],
      ["I have chest pain", 3],
    ]);
    console.log(run.steps.map((s) => `${s.said} => ${s.heard.join(" | ")}`).join("\n"));
    console.log("app turn ms", run.events.filter((e) => e.event === "care_request").map((e) => e.ms).join(", "));

    const reports = await db().select().from(schema.medicationReports);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ householdId: home.elder.householdId, status: "taken" });

    const memories = JSON.stringify(await db().select().from(schema.elderMemories));
    expect(memories).toContain("Priya");
    expect(memories).not.toContain("Ravi");

    const [user] = await db().select().from(schema.users).where(eq(schema.users.id, home.elder.userId));
    expect(user.speechPace).toBe("slow");

    expect(await db().select().from(schema.alerts)).toMatchObject([{ householdId: home.elder.householdId, source: "spoken" }]);
    expect(run.steps.at(-1)!.heard[0]).toContain("one one two");

    const after = await getDashboard(home.caregiver);
    const taken = (d: typeof after) => d.medications!.flatMap((m) => m.slots).filter((s) => s.state === "reported_taken").length;
    expect(taken(after)).toBe(taken(before) + 1);
    expect(taken(await getDashboard(other.caregiver))).toBe(taken(before));
  });

  it("after consent is withdrawn the family is not told, and the 112 guidance is still spoken", { timeout: 120_000 }, async () => {
    const home = await household();
    await setConsent(home.elder, false);
    const run = await talk(home.token, [["I have chest pain", 3]]);
    expect(run.steps[0].heard[0]).toContain("one one two");
    expect(run.events.find((e) => e.event === "urgent_sent")).toMatchObject({ family_alerted: false });
    expect(await db().select().from(schema.notifications)).toHaveLength(0);
  });
});
