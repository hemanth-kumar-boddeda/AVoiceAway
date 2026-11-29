import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { addContact, listContacts, removeContact } from "@/server/care/contacts";
import { addMedicineDirect } from "@/server/care/med-drafts";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function household() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t", kind: "fresh" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { caregiver, elder };
}
const med = { name: "Telma", doseText: "40 mg, one tablet", slots: ["morning" as const], checkedAgainstPrescription: true as const };
const contact = { name: "Priya", relation: "daughter", phone: "+919876543210", isEmergency: true };

describe("caregiver completes what the elder could not say", () => {
  it("needs the elder's sharing consent first", async () => {
    const { caregiver } = await household();
    await getDb().delete(schema.consents);
    await expect(addMedicineDirect(caregiver, med)).rejects.toMatchObject({ status: 403 });
    await expect(addContact(caregiver, contact)).rejects.toMatchObject({ status: 403 });
  });

  it("adds a medicine with dose and times once, with an audit event, and refuses a duplicate", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    const { medicationId } = await addMedicineDirect(caregiver, med);
    expect(await getDb().select().from(schema.medicationSlots).where(eq(schema.medicationSlots.medicationId, medicationId))).toHaveLength(1);
    await expect(addMedicineDirect(caregiver, { ...med, name: "telma" })).rejects.toMatchObject({ status: 409 });
    const events = await getDb().select().from(schema.careEvents).where(and(eq(schema.careEvents.householdId, caregiver.householdId), eq(schema.careEvents.type, "medication.added_by_caregiver")));
    expect(events).toHaveLength(1);
  });

  it("stores contacts per household, refuses duplicates, audits without the number, and never leaks across households", async () => {
    const a = await household();
    const b = await household();
    await setConsent(a.elder, true);
    await setConsent(b.elder, true);
    const { id } = await addContact(a.caregiver, contact);
    await expect(addContact(a.caregiver, contact)).rejects.toMatchObject({ status: 409 });
    expect((await listContacts(a.caregiver)).map((c) => c.name)).toEqual(["Priya"]);
    expect(await listContacts(b.caregiver)).toEqual([]);
    await expect(removeContact(b.caregiver, id)).rejects.toMatchObject({ status: 404 });
    const events = await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.householdId, a.caregiver.householdId));
    expect(JSON.stringify(events)).not.toContain("9876543210");
    await removeContact(a.caregiver, id);
    expect(await listContacts(a.caregiver)).toEqual([]);
  });

  it("rejects numbers that are not international format and elders using the caregiver tools", async () => {
    const { caregiver, elder } = await household();
    await setConsent(elder, true);
    const { ContactBody } = await import("@/server/care/contacts");
    expect(ContactBody.safeParse({ ...contact, phone: "98765" }).success).toBe(false);
    await expect(addContact(elder, contact)).rejects.toMatchObject({ status: 403 });
    await expect(addMedicineDirect(elder, med)).rejects.toMatchObject({ status: 403 });
    expect(caregiver.role).toBe("caregiver");
  });
});
