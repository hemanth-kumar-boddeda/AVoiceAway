import { elderLabel } from "@/server/demo";
import type { SessionUser } from "@/server/auth/sessions";
import { getDb } from "@/server/db";
import { getCareDigest } from "./digest";

type Digest = Awaited<ReturnType<typeof getCareDigest>>;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clock = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toLowerCase();
const STATUS = { taken: "said they took it", not_taken: "said they did not take it" } as const;

/**
 * A self-contained, printable page ("Save as PDF" from the browser) built ONLY from the consent-gated digest, so it can
 * never show more than the caregiver already sees. Every medicine line says "reported", never "verified" or "missed".
 * Pure: no database access, so it is easy to test.
 */
export function renderCareReport(input: { elderName: string; generatedAt: Date; digest: Digest }): string {
  const { elderName, generatedAt, digest } = input;
  const rows = digest.days
    .map((d) => {
      const meds = d.medications.length
        ? d.medications.map((m) => `<li>${esc(m.medication)}, ${esc(m.slot)}: ${STATUS[m.status as keyof typeof STATUS] ?? esc(m.status)} (told AVoiceAway at ${esc(clock(m.reportedAt, digest.timeZone))})</li>`).join("")
        : "<li class=\"none\">No medicine report. This does not mean a dose was missed.</li>";
      const well = d.wellness.length ? d.wellness.map((w) => `<li>${esc(w.kind)}: ${esc(w.label)}</li>`).join("") : "<li class=\"none\">Nothing mentioned.</li>";
      return `<section><h2>${esc(d.date)}</h2><h3>Medicines (self-reported)</h3><ul>${meds}</ul><h3>How they said they felt</h3><ul>${well}</ul></section>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AVoiceAway care report for ${esc(elderName)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1c1917}h1{font-size:1.6rem}h2{font-size:1.2rem;margin:1.5rem 0 .25rem;border-bottom:1px solid #d6d3d1}h3{font-size:1rem;margin:.75rem 0 .25rem}ul{margin:0;padding-left:1.2rem}.none{color:#57534e}.note{background:#fef3c7;border:1px solid #d97706;padding:.75rem;border-radius:.5rem}@media print{body{margin:0}}</style></head><body><h1>AVoiceAway care report: ${esc(elderName)}</h1><p>Generated ${esc(generatedAt.toISOString().slice(0, 16).replace("T", " "))} UTC. Times shown in ${esc(digest.timeZone)}. Synthetic demo data unless your household is real.</p><p class="note">${esc(digest.note)} This report is not medical advice and does not show whether anyone is safe or well. In an emergency call 112.</p>${rows}</body></html>`;
}

/** Same access rules as the digest: caregivers need the elder's consent and see only the kinds the elder shares. */
export async function getCareReport(actor: SessionUser, days = 7, now = new Date()) {
  const digest = await getCareDigest(actor, days, now);
  const elder = await getDb().query.users.findFirst({ where: (u, { and, eq }) => and(eq(u.householdId, actor.householdId), eq(u.role, "elder")) });
  const html = renderCareReport({ elderName: elder ? elderLabel(elder) : "Elder", generatedAt: now, digest });
  return { html, filename: `avoiceaway-care-report-${digest.days[0]?.date ?? "today"}.html` };
}
