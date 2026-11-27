import { createHash, randomBytes, randomInt } from "node:crypto";

// No 0/O, 1/I/L, U: easy to read aloud and type on a phone.
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const INVITE_LENGTH = 8;

/** 256-bit random bearer token. Only its hash is stored. */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Displayed as XXXX-XXXX. 30^8 ≈ 6.6e11 combinations, plus expiry and pairing rate limits. */
export function newInviteCode(): string {
  let code = "";
  for (let i = 0; i < INVITE_LENGTH; i++) code += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** Uppercases and strips separators; returns null if it cannot be a valid code. */
export function normalizeInviteCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== INVITE_LENGTH) return null;
  for (const ch of code) if (!INVITE_ALPHABET.includes(ch)) return null;
  return code;
}
