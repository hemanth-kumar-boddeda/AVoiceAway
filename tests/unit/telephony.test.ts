import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { asLanguage, elderAlertLine, family, prompts } from "@/server/alerts/messages";
import { callTwiml, createTwilio, E164, mapStatus, telephonyFromEnv, twilioSignature, twimlToken, verifyTwilioSignature, verifyTwimlToken } from "@/server/alerts/telephony";
import { detectAmbiguousDistress, detectUrgent } from "@/server/voice/urgent";

describe("Twilio request signature", () => {
  // Twilio's documented scheme: HMAC-SHA1 over the URL followed by each POST field name and value in sorted order, base64.
  const url = "https://avoiceaway.example/api/telephony/status?n=11111111-1111-4111-8111-111111111111";
  const params = { MessageStatus: "delivered", MessageSid: "SM1", To: "+919876543210" };
  it("accepts the right signature and refuses a changed field, URL, token, or a missing header", () => {
    const sig = twilioSignature("secret", url, params);
    expect(verifyTwilioSignature("secret", url, params, sig)).toBe(true);
    expect(verifyTwilioSignature("secret", url, { ...params, MessageStatus: "failed" }, sig)).toBe(false);
    expect(verifyTwilioSignature("secret", url.replace("11111111", "22222222"), params, sig)).toBe(false);
    expect(verifyTwilioSignature("other", url, params, sig)).toBe(false);
    expect(verifyTwilioSignature("secret", url, params, null)).toBe(false);
    expect(verifyTwilioSignature("secret", url, params, "")).toBe(false);
  });
  it("matches a hand-built reference (sorted keys, no separators)", () => {
    const data = url + "MessageSid" + "SM1" + "MessageStatus" + "delivered" + "To" + "+919876543210";
    expect(twilioSignature("secret", url, params)).toBe(createHmac("sha1", "secret").update(data).digest("base64"));
  });
});

describe("what a provider receipt proves", () => {
  it("a text is delivered only on the carrier's delivery receipt", () => {
    expect(mapStatus("sms", "delivered")?.state).toBe("delivered");
    for (const s of ["queued", "sent", "accepted"]) expect(mapStatus("sms", s)?.state).toBe("provider_accepted");
    for (const s of ["undelivered", "failed"]) expect(mapStatus("sms", s)).toMatchObject({ state: "failed" });
    expect(mapStatus("sms", "whatever")).toBeNull();
  });
  it("a call is delivered only when answered; ringing, busy and no answer are not", () => {
    expect(mapStatus("call", "ringing")?.state).toBe("provider_accepted");
    expect(mapStatus("call", "in-progress")?.state).toBe("delivered");
    expect(mapStatus("call", "completed", { duration: "12" })?.state).toBe("delivered");
    expect(mapStatus("call", "completed", { duration: "0" })).toMatchObject({ state: "failed", error: "call_not_answered" });
    for (const s of ["busy", "no-answer", "failed", "canceled"]) expect(mapStatus("call", s)?.state).toBe("failed");
  });
  it("says in the evidence that an answered call may be a voicemail", () => {
    expect(mapStatus("call", "in-progress")?.evidence).toMatch(/voicemail/);
  });
});

describe("the Twilio adapter", () => {
  const ok = (sid: string) => new Response(JSON.stringify({ sid }), { status: 201 });
  it("is plainly 'not configured' without credentials and never pretends to send", async () => {
    const t = telephonyFromEnv({});
    expect(t.configured).toBe(false);
    await expect(t.send({ channel: "sms", to: "+919876543210", text: "x", spokenLanguage: "en-IN", notificationId: "n" })).rejects.toMatchObject({ kind: "not_configured" });
  });
  it("sends the number, text and callback to the right endpoint with basic auth, and returns only Twilio's reference", async () => {
    let seen: { url: string; auth: string; form: URLSearchParams } | null = null;
    const t = createTwilio({ accountSid: "ACx", authToken: "tok", from: "+15005550006", baseUrl: "https://s.example", fetch: (async (url: string, init: RequestInit) => ((seen = { url, auth: (init.headers as Record<string, string>).authorization, form: new URLSearchParams(String(init.body)) }), ok("SM9"))) as unknown as typeof fetch });
    await expect(t.send({ channel: "sms", to: "+919876543210", text: "hello", spokenLanguage: "en-IN", notificationId: "nid" })).resolves.toEqual({ providerRef: "SM9" });
    expect(seen!.url).toBe("https://api.twilio.com/2010-04-01/Accounts/ACx/Messages.json");
    expect(seen!.auth).toBe(`Basic ${Buffer.from("ACx:tok").toString("base64")}`);
    expect(Object.fromEntries(seen!.form)).toMatchObject({ To: "+919876543210", From: "+15005550006", Body: "hello", StatusCallback: "https://s.example/api/telephony/status?n=nid" });
  });
  it("a call carries a spoken message and 'press 1' only when it can receive the keypress", async () => {
    expect(callTwiml("Alert <now> & more", "en-IN", "https://s.example/g?n=1&x=2")).toContain("Alert &lt;now&gt; &amp; more");
    expect(callTwiml("Alert", "en-IN", "https://s.example/g?n=1&x=2")).toContain('action="https://s.example/g?n=1&amp;x=2"');
    expect(callTwiml("Alert", "en-IN", null)).not.toContain("Gather");
  });
  it("maps provider trouble to retryable and non-retryable errors, never leaking the response body", async () => {
    const mk = (res: Response) => createTwilio({ accountSid: "AC", authToken: "secret-token", from: "+1", baseUrl: null, fetch: (async () => res) as unknown as typeof fetch });
    const input = { channel: "call" as const, to: "+919876543210", text: "x", spokenLanguage: "en-IN", notificationId: "n" };
    await expect(mk(new Response("", { status: 503 })).send(input)).rejects.toMatchObject({ kind: "unavailable" });
    await expect(mk(new Response("", { status: 429 })).send(input)).rejects.toMatchObject({ kind: "unavailable" });
    const refused = mk(new Response(JSON.stringify({ code: 21608, message: "secret-token leaked?" }), { status: 400 })).send(input);
    await expect(refused).rejects.toMatchObject({ kind: "rejected", message: expect.not.stringContaining("secret-token") });
    const netDown = createTwilio({ accountSid: "AC", authToken: "t", from: "+1", baseUrl: null, fetch: (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch });
    await expect(netDown.send(input)).rejects.toMatchObject({ kind: "unavailable" });
  });
  it("phone numbers must be international format", () => {
    for (const good of ["+919876543210", "+14155552671"]) expect(E164.test(good)).toBe(true);
    for (const bad of ["9876543210", "+0123456789", "+91 98765 43210", "tel:+91", "+91987654321012345"]) expect(E164.test(bad)).toBe(false);
  });
});

describe("explicit requests for help and a bare 'help me'", () => {
  it.each([
    "please call an ambulance",
    "I need an ambulance now",
    "call 112",
    "I need emergency help",
    "save me",
    "అంబులెన్స్ పిలవండి",
    "కాపాడండి",
    "एम्बुलेंस बुलाओ",
    "बचाओ",
    "ambulance bulao",
  ])("raises: %s", (said) => expect(detectUrgent(said)).toMatchObject({ urgent: true }));
  it.each(["what if I need an ambulance", "my neighbour called an ambulance yesterday", "I don't need an ambulance", "the serial showed an ambulance", "అంబులెన్స్ అవసరం లేదు"])("does not raise: %s", (said) => expect(detectUrgent(said).urgent).toBe(false));
  it.each(["help me", "Help!", "please help me", "మదత్".replace("మదత్", "నాకు సహాయం కావాలి"), "मुझे मदद चाहिए", "मदद करो"])("is asked about, not assumed: %s", (said) => {
    expect(detectUrgent(said).urgent).toBe(false);
    expect(detectAmbiguousDistress(said)).toBe(true);
  });
  it.each(["help me with my tablet", "can you help me remember", "I helped my neighbour today", "मेरी दवा में मदद करो ज़रा"])("is ordinary talk: %s", (said) => expect(detectAmbiguousDistress(said)).toBe(false));
});

describe("fixed wording", () => {
  const all = (l: "en-IN" | "te-IN" | "hi-IN") => [
    family.alert(l, "Lakshmi"),
    family.noResponse(l, "Lakshmi", "medicine", "morning"),
    family.noResponse(l, "Lakshmi", "checkin"),
    ...(["open", "escalated", "acknowledged", "closed"] as const).flatMap((state) => [true, false].flatMap((acknowledged) => (["none", "app_or_phone_sent", "delivered"] as const).flatMap((reached) => [true, false].map((noFamilyAlerted) => elderAlertLine(l, { state, acknowledged, reached, noFamilyAlerted }))))),
  ];
  it.each(["en-IN", "te-IN", "hi-IN"] as const)("no %s sentence promises help, safety or a missed dose", (l) => {
    for (const t of all(l)) {
      expect(t).not.toMatch(/(?<!not mean )help (is|will be) (coming|on the way)/i);
      expect(t).not.toMatch(/you are safe|don't worry|సురక్షితం|सुरक्षित हैं/i);
    }
  });
  it("every family message about an emergency says AVoiceAway did not call emergency services", () => {
    expect(family.alert("en-IN", "Lakshmi")).toMatch(/has not called emergency services/);
    expect(family.alert("hi-IN", "Lakshmi")).toMatch(/कॉल नहीं करता/);
    expect(family.alert("te-IN", "Lakshmi")).toMatch(/కాల్ చేయలేదు/);
  });
  it("the elder's alert line always keeps the 112 pointer", () => {
    for (const l of ["en-IN", "te-IN", "hi-IN"] as const) for (const t of all(l).slice(3)) expect(t).toContain("112");
  });
  it("reminders name medicines and the form of address; they give no dose", () => {
    expect(prompts.medicineReminder("te-IN", ["BP tablet", "sugar tablet"], "అమ్మా")).toBe("అమ్మా, BP tablet మరియు sugar tablet వేసుకునే సమయం అయింది అండి. వేసుకున్నాక నాకు చెప్పండి.");
    expect(prompts.medicineReminder("hi-IN", ["BP tablet"])).toContain("जी");
    expect(prompts.wellnessCheckin("hi-IN", 10)).toContain("जी");
  });
  it("unknown languages fall back to English", () => expect(asLanguage("mr-IN")).toBe("en-IN"));
});

describe("trial accounts: call words served from our URL instead of inline TwiML", () => {
  const run = async (twimlUrl: boolean, baseUrl: string | null) => {
    let form = new URLSearchParams();
    const t = createTwilio({ accountSid: "ACx", authToken: "tok", from: "+15005550006", baseUrl, twimlUrl, fetch: (async (_u: string, init: RequestInit) => ((form = new URLSearchParams(String(init.body))), new Response(JSON.stringify({ sid: "CA1" }), { status: 201 }))) as unknown as typeof fetch });
    await t.send({ channel: "call", to: "+919876543210", text: "secret words", spokenLanguage: "en-IN", notificationId: "nid" });
    return form;
  };
  it("sends a Url and no Twiml (the words never travel in the request)", async () => {
    const f = await run(true, "https://s.example");
    expect(f.get("Url")).toBe(`https://s.example/api/telephony/twiml?n=nid&t=${twimlToken("tok", "nid")}`);
    expect(f.has("Twiml")).toBe(false);
    expect(f.get("StatusCallback")).toBe("https://s.example/api/telephony/status?n=nid");
  });
  it("without a public address it cannot serve a Url, so it keeps the inline words", async () => {
    const f = await run(true, null);
    expect(f.has("Url")).toBe(false);
    expect(f.get("Twiml")).toContain("secret words");
  });
  it("default mode is unchanged", async () => {
    const f = await run(false, "https://s.example");
    expect(f.get("Twiml")).toContain("Press 1");
    expect(f.has("Url")).toBe(false);
  });
});

describe("per-call TwiML token", () => {
  it("is stable, scoped to one id and one secret, and checks in constant shape", () => {
    expect(twimlToken("tok", "a")).toBe(twimlToken("tok", "a"));
    expect(twimlToken("tok", "a")).not.toBe(twimlToken("tok", "b"));
    expect(twimlToken("tok", "a")).not.toBe(twimlToken("tok2", "a"));
    expect(verifyTwimlToken("tok", "a", twimlToken("tok", "a"))).toBe(true);
    for (const bad of [null, "", "short", twimlToken("tok", "b"), twimlToken("tok", "a") + "x"]) expect(verifyTwimlToken("tok", "a", bad)).toBe(false);
  });
});
