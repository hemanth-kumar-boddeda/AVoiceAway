import { describe, expect, it } from "vitest";
import { logEvent, routeLabel, scrub } from "@/server/log";

// Finale hardening: operational logs must never carry transcripts, phone numbers, secrets, health details or query strings.
const capture = (event: string, fields: Record<string, unknown>) => {
  let line = "";
  logEvent("warn", event, fields, (l) => (line = l));
  return { line, obj: JSON.parse(line) as Record<string, unknown> };
};

describe("structured operational log", () => {
  it("writes one JSON object with a timestamp, level and event", () => {
    const { obj } = capture("speech.budget_refused", { kind: "stt", tier: "public", ms: 12, ok: true });
    expect(obj).toMatchObject({ level: "warn", event: "speech.budget_refused", kind: "stt", tier: "public", ms: 12 });
    expect(typeof obj.ts).toBe("string");
  });

  it("drops content, contact details and secrets by field name AND by value", () => {
    const SECRET = "sk_live_" + "x".repeat(40);
    const { line } = capture("x", {
      transcript: "Nenu morning BP tablet vesukunna",
      text: "chest pain",
      reply: "Call 112",
      phone: "+919876500001",
      to: "+919876500001",
      token: SECRET,
      cookie: "avoiceaway_session=abc",
      query: "?token=abc",
      symptom: "dizzy",
      reason: "+91 98765 00001", // allowed key, but the value looks like a phone number
      code: SECRET, // allowed key, but the value looks like a long secret
      kind: "has spaces so it is free text",
      route: "/api/x?token=abc",
    });
    for (const bad of ["Nenu", "chest", "Call 112", "98765", SECRET, "abc", "dizzy", "free text", "token"]) expect(line).not.toContain(bad);
  });

  it("keeps ids and short codes", () => {
    const id = "6f1c2b9e-1d2a-4c3b-8a7e-0b1c2d3e4f50";
    expect(capture("x", { householdId: id, reason: "number_not_authorized", channel: "sms" }).obj).toMatchObject({ householdId: id, reason: "number_not_authorized", channel: "sms" });
  });

  it("errors keep their name and code, and the message is scrubbed", () => {
    const err = Object.assign(new Error('insert on "care_events" failed for ravi@example.com, +919876500001, token ' + "a".repeat(40)), { code: "23503" });
    const { obj, line } = capture("api.error", { err });
    expect(obj.err).toMatchObject({ name: "Error", code: "23503" });
    for (const bad of ["ravi@example.com", "9876500001", "a".repeat(40), "care_events"]) expect(line).not.toContain(bad);
    expect(scrub("x".repeat(500)).length).toBeLessThanOrEqual(160);
  });

  it("a wrapped database error logs the driver's code, never the SQL or its parameter values", () => {
    const cause = Object.assign(new Error("canceling statement due to lock timeout"), { code: "55P03" });
    const err = new Error('Failed query: select "token_hash" from "sessions" where "token_hash" = $1\nparams: 9f2c8a7b6d5e4f3a2b1c0d9e8f7a6b5c,+919876500001', { cause });
    const { obj, line } = capture("api.error", { err });
    expect(obj.err).toMatchObject({ code: "55P03", query: true, message: "canceling statement due to lock timeout" });
    for (const bad of ["token_hash", "sessions", "9f2c8a7b", "9876500001", "params"]) expect(line).not.toContain(bad);
    const bare = capture("api.error", { err: new Error("Failed query: select 1\nparams: secret-value") });
    expect(bare.line).not.toContain("secret-value");
    expect(bare.obj.err).toMatchObject({ message: "database query failed" });
  });

  it("route labels hide ids and never include the query", () => {
    expect(routeLabel("/api/alerts/6f1c2b9e-1d2a-4c3b-8a7e-0b1c2d3e4f50/ack")).toBe("/api/alerts/:id/ack");
    expect(routeLabel("/api/proactive/42")).toBe("/api/proactive/:n");
  });
});
