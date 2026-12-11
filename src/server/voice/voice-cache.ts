import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { VoiceLanguage } from "./language";
import { URGENT_REPLIES } from "./urgent";

/**
 * Stored recordings of FIXED text only (the emergency guidance in urgent.ts). A recording is used only when its entry
 * says `approved: true`, which a person sets after listening to it. Everything else is spoken live. The manifest and
 * clips live in assets/voice/cache/ and are made by scripts/voice-cache.mjs (which spends ElevenLabs credits: never run
 * it without the owner's approval).
 *
 * Fallback order for the fixed emergency guidance (finale hardening):
 *   1. an approved stored recording: no key, no credits, no provider call; the browser also keeps a copy once it has
 *      loaded one (/api/voice/emergency-audio), so it can still PLAY it if the connection drops later;
 *   2. live text-to-speech, charged to the speech budget like any reply;
 *   3. the phone's own speech engine reading the same words (voice-panel.tsx);
 *   4. the words on screen, with the Call 112 dialer link, which needs no app server at all.
 * None of this detects an emergency or sends an alert offline: recognising speech and notifying family need the internet.
 */
export const textKey = (text: string) => createHash("sha256").update(text.normalize("NFC")).digest("hex").slice(0, 16);

type Manifest = { clips?: { id: string; key: string; file: string; approved?: boolean }[] };
export type StoredClip = { audio: Uint8Array; contentType: string };

const DEFAULT_DIR = () => path.join(process.cwd(), "assets", "voice", "cache");
const TYPES: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg" };
const SAFE_FILE = /^[\w.-]+\.(mp3|wav|ogg)$/;

/** The approved recording for exactly this text, with its content type, or null. Never calls a provider. */
export async function readStoredClip(text: string, dir = DEFAULT_DIR()): Promise<StoredClip | null> {
  try {
    const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8")) as Manifest;
    const hit = manifest.clips?.find((c) => c.approved === true && c.key === textKey(text) && SAFE_FILE.test(c.file));
    if (!hit) return null;
    const audio = new Uint8Array(await readFile(path.join(dir, hit.file)));
    return audio.length ? { audio, contentType: TYPES[path.extname(hit.file)] } : null;
  } catch {
    return null; // no cache, no manifest, or a missing file: speak live
  }
}

/** Kept for existing callers: the bytes only. */
export async function readCachedClip(text: string, dir = DEFAULT_DIR()): Promise<Uint8Array | null> {
  return (await readStoredClip(text, dir))?.audio ?? null;
}

/** The approved recording of the fixed emergency guidance in one language, or null when none has been approved. */
export const readEmergencyClip = (language: VoiceLanguage, dir = DEFAULT_DIR()) => readStoredClip(URGENT_REPLIES[language], dir);
