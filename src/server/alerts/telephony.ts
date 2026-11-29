import { createHmac, timingSafeEqual } from "node:crypto";
import { ProviderError } from "@/server/providers/types";

/**
 * The only door out to a phone: Twilio's REST API over fetch, no SDK. It sends an SMS or starts a call and returns the
 * provider's own reference. "Accepted" means Twilio took the request; it is NOT delivery. Delivery is learned only from
 * Twilio's signed status callbacks (see mapStatus). With no credentials it reports `configured: false` and the caller
 * records an honest failure: nothing here pretends to have sent anything.
 */
export type Channel = "sms" | "call";
export type SendInput = { channel: Channel; to: string; text: string; /** Language for the spoken call, "en-IN" or "hi-IN". */ spokenLanguage: string; notificationId: string };
export interface Telephony {
  configured: boolean;
  /** True when Twilio can reach us with receipts and keypresses (PUBLIC_BASE_URL is set). Without it a send can never become "delivered". */
  receipts: boolean;
  send(input: SendInput, signal?: AbortSignal): Promise<{ providerRef: string }>;
}

type Env = Record<string, string | undefined>;
export type TelephonyConfig = {
  accountSid: string;
  authToken: string;
  from: string;
  baseUrl: string | null;
  /** Trial accounts refuse inline Twiml. With this on (and baseUrl set) the call carries a signed-fetch Url instead and Twilio asks /api/telephony/twiml for the words. */
  twimlUrl?: boolean;
  fetch?: typeof fetch;
};

export const E164 = /^\+[1-9]\d{7,14}$/;

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

/** What the person hears when the call is answered. Press 1 = "I have seen this", which acknowledges the alert. */
export function callTwiml(text: string, language: string, gatherUrl: string | null, playUrl: string | null = null): string {
  const say = (t: string) => `<Say language="${xml(language)}">${xml(t)}</Say>`;
  // Regional audio (Telugu has no Twilio voice): the clip already contains the "press 1" sentence. If Twilio cannot fetch it, the call ends quietly rather than speaking the wrong language.
  if (playUrl && gatherUrl) return `<Response><Gather numDigits="1" timeout="10" action="${xml(gatherUrl)}"><Play>${xml(playUrl)}</Play></Gather><Play>${xml(playUrl)}</Play></Response>`;
  if (!gatherUrl) return `<Response>${say(text)}${say(text)}</Response>`;
  return `<Response><Gather numDigits="1" timeout="8" action="${xml(gatherUrl)}">${say(text)}${say("Press 1 to say you have seen this alert.")}</Gather>${say(text)}</Response>`;
}

export function createTwilio(cfg: TelephonyConfig): Telephony {
  const f = cfg.fetch ?? fetch;
  const base = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}`;
  const auth = `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`;
  return {
    configured: true,
    receipts: Boolean(cfg.baseUrl),
    async send(input, signal) {
      const callback = cfg.baseUrl ? `${cfg.baseUrl}/api/telephony/status?n=${input.notificationId}` : null;
      const form = new URLSearchParams({ To: input.to, From: cfg.from });
      if (input.channel === "sms") {
        form.set("Body", input.text);
      } else {
        if (cfg.twimlUrl && cfg.baseUrl) form.set("Url", `${cfg.baseUrl}/api/telephony/twiml?n=${input.notificationId}&t=${twimlToken(cfg.authToken, input.notificationId)}`);
        else form.set("Twiml", callTwiml(input.text, input.spokenLanguage, cfg.baseUrl ? `${cfg.baseUrl}/api/telephony/gather?n=${input.notificationId}` : null));
        form.append("StatusCallbackEvent", "ringing");
        form.append("StatusCallbackEvent", "answered");
        form.append("StatusCallbackEvent", "completed");
      }
      if (callback) form.set("StatusCallback", callback);
      let res: Response;
      try {
        res = await f(`${base}/${input.channel === "sms" ? "Messages" : "Calls"}.json`, {
          method: "POST",
          headers: { authorization: auth, "content-type": "application/x-www-form-urlencoded" },
          body: form,
          signal: signal ?? AbortSignal.timeout(10_000),
        });
      } catch (err) {
        const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        throw new ProviderError("twilio", timedOut ? "timeout" : "unavailable", "The phone provider could not be reached.");
      }
      if (res.status === 429 || res.status >= 500) throw new ProviderError("twilio", "unavailable", `The phone provider is busy (${res.status}).`);
      if (!res.ok) {
        // 400-class: a bad number, an unverified trial number, bad credentials. Retrying the same request will not help.
        const body = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
        throw new ProviderError("twilio", "rejected", `The phone provider refused it${body.code ? ` (code ${body.code})` : ` (${res.status})`}.`);
      }
      const body = (await res.json()) as { sid?: string };
      if (!body.sid) throw new ProviderError("twilio", "unavailable", "The phone provider gave no reference.");
      return { providerRef: body.sid };
    },
  };
}

/** Telephony from the environment, or an object that says plainly it is not set up. */
export function telephonyFromEnv(env: Env = process.env, fetchImpl?: typeof fetch): Telephony {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM_NUMBER: from } = env;
  if (!sid?.trim() || !token?.trim() || !from?.trim()) {
    return {
      configured: false,
      receipts: false,
      async send() {
        throw new ProviderError("twilio", "not_configured", "Phone alerts need TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER.");
      },
    };
  }
  const baseUrl = env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") || null;
  return createTwilio({ accountSid: sid.trim(), authToken: token.trim(), from: from.trim(), baseUrl, twimlUrl: env.TWILIO_TWIML_MODE?.trim() === "url", fetch: fetchImpl });
}

/** Twilio signs the full callback URL plus the sorted form fields with the account's auth token (HMAC-SHA1, base64). */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function verifyTwilioSignature(authToken: string, url: string, params: Record<string, string>, header: string | null): boolean {
  if (!header) return false;
  const a = Buffer.from(twilioSignature(authToken, url, params));
  const b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scope for the TwiML fetch. Twilio does not always sign the request for a call's Url (seen on a trial account: no
 * X-Twilio-Signature header), so the URL itself carries a token that only this server can make and that fits ONE notification.
 */
export function twimlToken(authToken: string, notificationId: string): string {
  return createHmac("sha256", authToken).update(`twiml:${notificationId}`, "utf8").digest("base64url").slice(0, 32);
}
export function verifyTwimlToken(authToken: string, notificationId: string, token: string | null): boolean {
  if (!token) return false;
  const a = Buffer.from(twimlToken(authToken, notificationId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type DeliveryUpdate = { state: "provider_accepted" | "delivered" | "failed"; evidence: string; error?: string } | null;

/**
 * What a Twilio receipt proves. A text is "delivered" only on the carrier's delivery receipt. A call is "delivered" only
 * when someone or something ANSWERED it (a voicemail also answers, so this is "answered", not "a person heard it").
 * Ringing, queued and sent prove only that the provider has it.
 */
export function mapStatus(channel: Channel, status: string, extra: { duration?: string } = {}): DeliveryUpdate {
  const s = status.toLowerCase();
  if (channel === "sms") {
    if (s === "delivered") return { state: "delivered", evidence: "provider_receipt: carrier delivery receipt" };
    if (s === "undelivered" || s === "failed") return { state: "failed", evidence: "provider_receipt", error: `sms_${s}` };
    if (["queued", "accepted", "sending", "sent"].includes(s)) return { state: "provider_accepted", evidence: "provider_receipt" };
    return null;
  }
  if (s === "in-progress") return { state: "delivered", evidence: "provider_receipt: call answered (could be voicemail)" };
  if (s === "completed") return Number(extra.duration ?? 0) > 0 ? { state: "delivered", evidence: "provider_receipt: call answered (could be voicemail)" } : { state: "failed", evidence: "provider_receipt", error: "call_not_answered" };
  if (["busy", "no-answer", "failed", "canceled"].includes(s)) return { state: "failed", evidence: "provider_receipt", error: `call_${s.replace("-", "_")}` };
  if (["queued", "initiated", "ringing"].includes(s)) return { state: "provider_accepted", evidence: "provider_receipt" };
  return null;
}
