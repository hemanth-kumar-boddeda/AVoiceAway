import { expect, test } from "vitest";
import { CONSENT_TRANSLATIONS } from "@/app/elder/consent-translations";
import { CARE_SHARING_CONSENT } from "@/server/consent";

test("Hindi and Telugu consent translations are for the current consent wording", () => {
  for (const lang of ["hi-IN", "te-IN"] as const) expect(CONSENT_TRANSLATIONS[lang]?.version).toBe(CARE_SHARING_CONSENT.textVersion);
});
