import { requireRole } from "@/server/auth/sessions";
import { getCareReport } from "@/server/care/report";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

// Same gate as /api/care/digest (403 consent_required for a caregiver until the elder agrees). Downloaded as a file; nothing is stored.
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  const days = Number(req.nextUrl.searchParams.get("days") ?? 7);
  const { html, filename } = await getCareReport(actor, days);
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });
});
