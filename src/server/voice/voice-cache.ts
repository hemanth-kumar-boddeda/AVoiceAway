import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Stored recordings of FIXED text only (the emergency guidance in urgent.ts). A recording is used only when its entry
 * says `approved: true`, which a person sets after listening to it. Everything else is spoken live. The manifest and
 * clips live in assets/voice/cache/ and are made by scripts/voice-cache.mjs.
 */
export const textKey = (text: string) => createHash("sha256").update(text.normalize("NFC")).digest("hex").slice(0, 16);

type Manifest = { clips?: { id: string; key: string; file: string; approved?: boolean }[] };

export async function readCachedClip(text: string, dir = path.join(process.cwd(), "assets", "voice", "cache")): Promise<Uint8Array | null> {
  try {
    const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8")) as Manifest;
    const hit = manifest.clips?.find((c) => c.approved === true && c.key === textKey(text) && /^[\w.-]+$/.test(c.file));
    return hit ? new Uint8Array(await readFile(path.join(dir, hit.file))) : null;
  } catch {
    return null; // no cache, no manifest, or a missing file: speak live
  }
}
