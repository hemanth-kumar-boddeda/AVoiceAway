import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { caregiverAlerts, elderAlertStatus, raiseAlert, telephonyAllowed } from "@/server/alerts/service";
import { telephonyFromEnv } from "@/server/alerts/telephony";
import { requireRole } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { clientIp, route, sessionFromRequest } from "@/server/http";
import { runTick, schedulerStatus } from "@/server/proactive/tick";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };

/** Caregiver: recent alerts with the true state of every delivery, and what this installation can really do. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const t = telephonyFromEnv();
  const [me] = await getDb().select({ phone: schema.users.phone }).from(schema.users).where(eq(schema.users.id, actor.userId));
  return NextResponse.json(
    {
      alerts: await caregiverAlerts(actor),
      myPhone: me?.phone ?? null,
      // What can really happen: no credentials means texts and calls are recorded as failed, never sent.
      telephony: { configured: t.configured, receipts: t.receipts, allowedForThisHousehold: await telephonyAllowed(getDb(), actor.householdId) },
      scheduler: schedulerStatus(),
    },
    { headers: noStore },
  );
});

/** Elder: the SOS button. Raises the same alert as an emergency said aloud. It does not call 112 and says so. */
export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const limit = await consumeRateLimit(`sos:${actor.userId}:${clientIp(req)}`, 10, 600);
  if (!limit.allowed) throw new AppError(429, "rate_limited", "Please call 112 directly.");
  const raised = await raiseAlert({ householdId: actor.householdId, elderId: actor.userId, source: "sos_button" });
  void runTick().catch(() => undefined); // start sending now instead of waiting for the next scheduled pass
  const row = await getDb().query.users.findFirst({ where: (u, { eq }) => eq(u.id, actor.userId) });
  return NextResponse.json({ ...raised, status: await elderAlertStatus(actor, row?.preferredLanguage ?? "en-IN") }, { status: 201, headers: noStore });
});
