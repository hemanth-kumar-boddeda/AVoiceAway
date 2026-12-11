import { NextResponse } from "next/server";
import { elderAlertStatus, emergencyRecipients } from "@/server/alerts/service";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { getUiLanguage } from "@/server/voice/persona";

export const dynamic = "force-dynamic";

/** Elder: the real state of their latest alert, in the language of their screen. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  return NextResponse.json({ alert: await elderAlertStatus(actor, await getUiLanguage(actor.userId)), recipients: await emergencyRecipients(actor.householdId) }, { headers: { "cache-control": "no-store" } });
});
