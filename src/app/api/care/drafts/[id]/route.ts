import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { ConfirmBody, confirmDraft, dismissDraft } from "@/server/care/med-drafts";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const Body = z.discriminatedUnion("action", [z.object({ action: z.literal("confirm") }).extend(ConfirmBody.shape), z.object({ action: z.literal("dismiss") })]);

// A caregiver turns a medicine the elder named aloud into a real, scheduled medicine (after checking the prescription), or dismisses it.
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const { id } = await ctx.params;
  const body = Body.parse(await req.json());
  if (body.action === "dismiss") {
    await dismissDraft(actor, id);
    return NextResponse.json({ ok: true });
  }
  const { action: _a, ...input } = body;
  return NextResponse.json(await confirmDraft(actor, id, input));
});
