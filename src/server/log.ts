/**
 * Minimal structured operational logging (finale hardening): one JSON object per line on stdout/stderr, which Render and
 * `docker compose logs` show as is. It is for operating the service, not for analytics.
 *
 * Never logged: transcripts or any free text, phone numbers, e-mail addresses, secrets or tokens, cookies, request bodies, query
 * strings, and anything about a person's health. To make that hold even when a caller slips, only these fields are kept:
 *  - numbers and booleans;
 *  - short identifier-like strings (letters, digits and . _ : / - only, at most 64 characters), with anything that looks like a
 *    phone number or a long token dropped;
 *  - an error's name and code, and its message only after scrubbing (digit runs, e-mails, long tokens and quoted text removed).
 * Field names that suggest content or secrets (text, transcript, phone, token, ...) are dropped whatever their value.
 */
type Level = "info" | "warn" | "error";
type Value = string | number | boolean | null | undefined | Error | unknown;

const DENY = /(text|transcript|reply|utterance|message|body|phone|number|to|from|email|token|secret|password|key|cookie|auth|query|name|symptom|medic|health|note|content|audio)$/i;
const ALLOW_KEYS = new Set(["event", "level", "ts", "status", "code", "kind", "tier", "channel", "state", "reason", "method", "route", "ms", "count", "attempt", "provider", "language", "householdId", "alertId", "notificationId", "outcome", "role"]);
const SAFE = /^[\w.:/-]{1,64}$/;
const PHONE = /\+?\d[\d\s-]{6,}\d/;
const LONG_TOKEN = /[A-Za-z0-9_-]{32,}/;

export function scrub(message: string): string {
  return message
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/(["'`]).*?\1/g, "[quoted]")
    .replace(LONG_TOKEN, "[token]")
    .replace(/\+?\d[\d\s-]{5,}\d/g, "[n]")
    .slice(0, 160);
}

function clean(key: string, v: Value): unknown {
  if (!ALLOW_KEYS.has(key) && DENY.test(key)) return undefined;
  if (v === null || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return SAFE.test(v) && !PHONE.test(v) && !(LONG_TOKEN.test(v) && !/^[0-9a-f-]{36}$/i.test(v)) ? v : undefined;
  if (v instanceof Error) {
    // Drizzle wraps database errors as "Failed query: <sql> params: <values>": the values can be personal, so that text is never
    // logged. The underlying driver error (its SQLSTATE code and message) is used instead.
    const query = /^Failed query/i.test(v.message);
    const cause = (v as { cause?: unknown }).cause;
    const inner = query && cause instanceof Error ? cause : v;
    const code = (inner as { code?: unknown }).code;
    const message = query && inner === v ? "database query failed" : scrub(inner.message.replace(/\bparams:[\s\S]*$/i, ""));
    return { name: SAFE.test(inner.name) ? inner.name : "Error", ...(typeof code === "string" && SAFE.test(code) ? { code } : {}), ...(query ? { query: true } : {}), message };
  }
  return undefined;
}

export function logEvent(level: Level, event: string, fields: Record<string, Value> = {}, sink: (line: string, level: Level) => void = defaultSink) {
  const out: Record<string, unknown> = { ts: new Date().toISOString(), level, event: SAFE.test(event) ? event : "invalid_event" };
  for (const [k, v] of Object.entries(fields)) {
    if (k === "ts" || k === "level" || k === "event") continue;
    const c = clean(k, v);
    if (c !== undefined) out[k] = c;
  }
  sink(JSON.stringify(out), level);
}

function defaultSink(line: string, level: Level) {
  if (process.env.AVOICEAWAY_LOG === "off") return;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export const log = {
  info: (event: string, fields?: Record<string, Value>) => logEvent("info", event, fields),
  warn: (event: string, fields?: Record<string, Value>) => logEvent("warn", event, fields),
  error: (event: string, fields?: Record<string, Value>) => logEvent("error", event, fields),
};

/** An API path with ids replaced, so routes group together and no id-like value leaks. Never includes the query string. */
export const routeLabel = (pathname: string) => pathname.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n").slice(0, 64);
