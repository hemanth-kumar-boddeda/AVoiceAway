import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { forgetEmergencyAudio, heldEmergencyAudio, prefetchEmergencyAudio } from "@/lib/emergency-audio";
import { URGENT_REPLIES } from "@/server/voice/urgent";
import { readEmergencyClip, readStoredClip, textKey } from "@/server/voice/voice-cache";

// Finale hardening: fixed emergency guidance audio. Synthetic bytes only; nothing here calls a speech provider.
async function dir(clips: { key: string; file: string; approved?: boolean; bytes?: number[] }[]) {
  const d = await mkdtemp(path.join(tmpdir(), "avoiceaway-ea-"));
  for (const c of clips) if (c.bytes) await writeFile(path.join(d, c.file), Buffer.from(c.bytes));
  await writeFile(path.join(d, "manifest.json"), JSON.stringify({ clips: clips.map((c) => ({ id: c.file, key: c.key, file: c.file, approved: c.approved })) }));
  return d;
}

describe("stored emergency recordings (server)", () => {
  it("returns the approved clip for each language with the right content type", async () => {
    const d = await dir([
      { key: textKey(URGENT_REPLIES["te-IN"]), file: "te.mp3", approved: true, bytes: [1, 2] },
      { key: textKey(URGENT_REPLIES["hi-IN"]), file: "hi.wav", approved: true, bytes: [3] },
    ]);
    expect(await readEmergencyClip("te-IN", d)).toEqual({ audio: new Uint8Array([1, 2]), contentType: "audio/mpeg" });
    expect(await readEmergencyClip("hi-IN", d)).toEqual({ audio: new Uint8Array([3]), contentType: "audio/wav" });
    expect(await readEmergencyClip("en-IN", d)).toBeNull();
  });

  it("refuses unapproved, empty, unknown-type and path-escaping entries", async () => {
    const k = textKey(URGENT_REPLIES["en-IN"]);
    expect(await readStoredClip(URGENT_REPLIES["en-IN"], await dir([{ key: k, file: "en.mp3", approved: false, bytes: [1] }]))).toBeNull();
    expect(await readStoredClip(URGENT_REPLIES["en-IN"], await dir([{ key: k, file: "en.mp3", approved: true, bytes: [] }]))).toBeNull();
    expect(await readStoredClip(URGENT_REPLIES["en-IN"], await dir([{ key: k, file: "en.txt", approved: true, bytes: [1] }]))).toBeNull();
    expect(await readStoredClip(URGENT_REPLIES["en-IN"], await dir([{ key: k, file: "../en.mp3", approved: true }]))).toBeNull();
  });

  it("the repository ships no approved recording today, so nothing plays from storage until a person approves one", async () => {
    for (const l of ["te-IN", "hi-IN", "en-IN"] as const) expect(await readEmergencyClip(l)).toBeNull();
  });
});

describe("the browser's copy (client)", () => {
  beforeEach(() => forgetEmergencyAudio());
  const reply = (status: number, prerecorded: boolean, bytes = [7, 7]) => new Response(status === 200 ? new Uint8Array(bytes) : "{}", { status, headers: prerecorded ? { "x-avoiceaway-audio": "prerecorded" } : {} });

  it("keeps an approved recording and plays it with no network afterwards", async () => {
    let calls = 0;
    const f = (async (url: string) => (calls++, url.includes("te-IN") ? reply(200, true) : reply(404, false))) as unknown as typeof fetch;
    await prefetchEmergencyAudio(["te-IN", "hi-IN", "en-IN", "te-IN"], f);
    expect(calls).toBe(3);
    expect(heldEmergencyAudio("te-IN")?.size).toBe(2);
    expect(heldEmergencyAudio("hi-IN")).toBeNull();
    // Asking again (or being offline now) makes no request: the copy is already held.
    await prefetchEmergencyAudio(["te-IN"], (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch);
    expect(heldEmergencyAudio("te-IN")?.size).toBe(2);
  });

  it("keeps nothing for a missing recording, an unlabelled answer or a network error", async () => {
    await prefetchEmergencyAudio(["en-IN"], (async () => reply(200, false)) as unknown as typeof fetch);
    await prefetchEmergencyAudio(["hi-IN"], (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch);
    await prefetchEmergencyAudio(["te-IN"], (async () => reply(200, true, [])) as unknown as typeof fetch);
    expect([heldEmergencyAudio("en-IN"), heldEmergencyAudio("hi-IN"), heldEmergencyAudio("te-IN")]).toEqual([null, null, null]);
  });
});
