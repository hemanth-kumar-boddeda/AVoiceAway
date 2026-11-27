import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { providerStatus } from "@/server/env";

export const dynamic = "force-dynamic";

export async function GET() {
  let db: "ok" | "unavailable" = "ok";
  try {
    await getDb().execute(sql`select 1`);
  } catch {
    db = "unavailable";
  }
  return NextResponse.json(
    { status: db === "ok" ? "ok" : "degraded", db, providers: providerStatus() },
    { status: db === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
