import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { ContactBody, addContact, listContacts, removeContact } from "@/server/care/contacts";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const H = { "cache-control": "no-store" };

export const GET = route(async (req) => NextResponse.json({ contacts: await listContacts(requireRole(await sessionFromRequest(req), "caregiver")) }, { headers: H }));

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  return NextResponse.json(await addContact(actor, ContactBody.parse(await req.json())), { status: 201, headers: H });
});

export const DELETE = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const { id } = z.object({ id: z.string().uuid() }).parse(await req.json());
  await removeContact(actor, id);
  return NextResponse.json({ ok: true }, { headers: H });
});
