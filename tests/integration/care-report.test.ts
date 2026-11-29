import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent, setSharingCategory } from "@/server/consent";
import { getCareReport } from "@/server/care/report";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function paired() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { caregiver, elder };
}

describe("downloadable care report", () => {
  it("is refused to a caregiver until the elder consents, then built from the same gated digest", async () => {
    const { caregiver, elder } = await paired();
    await expect(getCareReport(caregiver)).rejects.toMatchObject({ status: 403, code: "consent_required" });
    await setConsent(elder, true);
    const { html, filename } = await getCareReport(caregiver, 3);
    expect(filename).toMatch(/^avoiceaway-care-report-\d{4}-\d{2}-\d{2}\.html$/);
    expect(html).toContain("not verified");
    expect(html).toContain("does not mean a dose was missed");
    expect(html).not.toMatch(/verified ingestion|missed a dose|they are safe|all is well/i);
  });

  it("hides a kind of information the elder chose not to share", async () => {
    const { caregiver, elder } = await paired();
    await setConsent(elder, true);
    await setSharingCategory(elder, "medication", false);
    const { html } = await getCareReport(caregiver, 3);
    expect(html).not.toMatch(/said they (took|did not take) it/);
  });
});
