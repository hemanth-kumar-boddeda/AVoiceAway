import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { confirmDraft, dismissDraft, listDrafts } from "@/server/care/med-drafts";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function household() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  const [draft] = await getDb().insert(schema.medicationDrafts).values({ householdId: demo.householdId, elderId: elder.userId, heardName: "Zyrtec", heardSlots: ["night"] }).returning();
  return { caregiver, elder, draft };
}
const input = { name: "Zyrtec", doseText: "10 mg, one tablet", slots: ["night" as const], checkedAgainstPrescription: true as const };

describe("medicine drafts from spoken setup", () => {
  it("are hidden until the elder has shared, and never on the list until a caregiver confirms", async () => {
    const { caregiver, elder, draft } = await household();
    await getDb().delete(schema.consents);
    expect(await listDrafts(caregiver)).toEqual([]);
    await setConsent(elder, true);
    expect((await listDrafts(caregiver)).map((d) => d.heardName)).toEqual(["Zyrtec"]);
    expect(await getDb().select().from(schema.medications).where(eq(schema.medications.name, "Zyrtec"))).toHaveLength(0);

    const { medicationId } = await confirmDraft(caregiver, draft.id, input);
    const [med] = await getDb().select().from(schema.medications).where(eq(schema.medications.id, medicationId));
    expect(med).toMatchObject({ name: "Zyrtec", doseText: "10 mg, one tablet", active: true });
    expect(await getDb().select().from(schema.medicationSlots).where(eq(schema.medicationSlots.medicationId, medicationId))).toHaveLength(1);
    expect(await listDrafts(caregiver)).toEqual([]);
    await expect(confirmDraft(caregiver, draft.id, input)).rejects.toMatchObject({ status: 404 }); // cannot be added twice
  });

  it("can be handled only by a caregiver of the same household, and dismissing adds nothing", async () => {
    const { caregiver, elder, draft } = await household();
    await expect(confirmDraft(elder, draft.id, input)).rejects.toBeDefined(); // the elder cannot activate their own draft
    const other = (await resolveSession((await createSyntheticDemoHousehold({ deviceLabel: "other" })).token))!;
    await expect(confirmDraft(other, draft.id, input)).rejects.toMatchObject({ status: 404 });
    await expect(dismissDraft(other, draft.id)).rejects.toMatchObject({ status: 404 });
    await dismissDraft(caregiver, draft.id);
    expect(await getDb().select().from(schema.medications).where(eq(schema.medications.name, "Zyrtec"))).toHaveLength(0);
    const [row] = await getDb().select().from(schema.medicationDrafts).where(eq(schema.medicationDrafts.id, draft.id));
    expect(row.status).toBe("dismissed");
  });
});

describe("duplicates", () => {
  it("refuses a second schedule for a medicine already on the list", async () => {
    const { caregiver, draft, elder } = await household();
    await confirmDraft(caregiver, draft.id, input);
    const [again] = await getDb().insert(schema.medicationDrafts).values({ householdId: caregiver.householdId, elderId: elder.userId, heardName: "zyrtec", heardSlots: [] }).returning();
    await expect(confirmDraft(caregiver, again.id, input)).rejects.toMatchObject({ status: 409 });
    expect(await getDb().select().from(schema.medications).where(eq(schema.medications.name, "Zyrtec"))).toHaveLength(1);
  });
});
