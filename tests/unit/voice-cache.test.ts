import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readCachedClip, textKey } from "@/server/voice/voice-cache";
import { URGENT_REPLIES } from "@/server/voice/urgent";

async function cacheDir(approved: boolean | undefined) {
  const dir = await mkdtemp(path.join(tmpdir(), "avoiceaway-cache-"));
  await writeFile(path.join(dir, "emergency-en.mp3"), Buffer.from([9, 9]));
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify({ clips: [{ id: "e", key: textKey(URGENT_REPLIES["en-IN"]), file: "emergency-en.mp3", approved }] }));
  return dir;
}

describe("stored emergency recordings", () => {
  it("plays only an approved clip for exactly the fixed text", async () => {
    const dir = await cacheDir(true);
    expect(await readCachedClip(URGENT_REPLIES["en-IN"], dir)).toEqual(new Uint8Array([9, 9]));
    expect(await readCachedClip("a different reply", dir)).toBeNull();
  });
  it("ignores an unapproved clip, a missing manifest and a path trick", async () => {
    expect(await readCachedClip(URGENT_REPLIES["en-IN"], await cacheDir(false))).toBeNull();
    expect(await readCachedClip(URGENT_REPLIES["en-IN"], await cacheDir(undefined))).toBeNull();
    expect(await readCachedClip(URGENT_REPLIES["en-IN"], path.join(tmpdir(), "no-such-avoiceaway-dir"))).toBeNull();
    const dir = await mkdtemp(path.join(tmpdir(), "avoiceaway-cache-"));
    await writeFile(path.join(dir, "manifest.json"), JSON.stringify({ clips: [{ key: textKey("x"), file: "../secret.txt", approved: true }] }));
    expect(await readCachedClip("x", dir)).toBeNull();
  });
});
