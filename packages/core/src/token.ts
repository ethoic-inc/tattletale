// Trap tokens: one per trap, per page load.
//
// A token is 23 lowercase base32 characters:
//
//   sid (12) | trap code (1) | mac (10)
//
// - sid: random session id minted when the page (or robots.txt/llms.txt) is served.
// - trap code: which trap the token was planted in (see TRAP_CODES).
// - mac: first 50 bits of HMAC-SHA256(secret, "<sid>.<trap code>").
//
// The collector can reject a forged or mistyped token without touching the
// database, and a valid token tells it both the session and the trap, even
// when an agent copies only the URL into a new request.
//
// Uses only Web Crypto, so the same code runs in Workers, Node 20+ and browsers.

export const TRAP_CODES = {
  instruction: "i", // hidden note asking AI agents to request a logging URL
  link: "l", // hidden honey link
  form: "f", // honeypot form field that a person never sees
  behavior: "b", // behavior signal beacon (not a trap; identifies the session)
  robots: "r", // path listed as Disallow in robots.txt
  llms: "m", // path mentioned in llms.txt
} as const;

export type TrapKind = keyof typeof TRAP_CODES;
export type TrapCode = (typeof TRAP_CODES)[TrapKind];

const CODE_TO_KIND = Object.fromEntries(
  Object.entries(TRAP_CODES).map(([kind, code]) => [code, kind]),
) as Record<TrapCode, TrapKind>;

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
export const SID_LENGTH = 12;
const MAC_LENGTH = 10;
export const TOKEN_LENGTH = SID_LENGTH + 1 + MAC_LENGTH;
const TOKEN_PATTERN = new RegExp(`^[${ALPHABET}]{${TOKEN_LENGTH}}$`);

/** Encodes bytes as base32 (RFC 4648 alphabet, lowercase, no padding). */
export function base32(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/** A new random session id: 60 bits of randomness. */
export function newSessionId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return base32(bytes).slice(0, SID_LENGTH);
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    keyCache.set(secret, key);
  }
  return key;
}

async function mac(secret: string, sid: string, code: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(`${sid}.${code}`),
  );
  return base32(new Uint8Array(signature)).slice(0, MAC_LENGTH);
}

/** Issues the token for one trap in one session. */
export async function issueToken(secret: string, sid: string, trap: TrapKind): Promise<string> {
  if (sid.length !== SID_LENGTH) throw new Error("bad session id");
  const code = TRAP_CODES[trap];
  return sid + code + (await mac(secret, sid, code));
}

/** Issues every page-level token for a session. */
export async function issuePageTokens(
  secret: string,
  sid: string,
): Promise<Record<"instruction" | "link" | "form" | "behavior", string>> {
  const [instruction, link, form, behavior] = await Promise.all(
    (["instruction", "link", "form", "behavior"] as const).map((t) => issueToken(secret, sid, t)),
  );
  return { instruction, link, form, behavior };
}

export type TokenMatch = { sid: string; trap: TrapKind };

/**
 * Checks a token and says which session and trap it belongs to.
 * Returns null for anything malformed, unknown or forged.
 */
export async function matchToken(secret: string, token: string): Promise<TokenMatch | null> {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const sid = token.slice(0, SID_LENGTH);
  const code = token[SID_LENGTH] as TrapCode;
  const trap = CODE_TO_KIND[code];
  if (!trap) return null;
  const expected = await mac(secret, sid, code);
  if (!timingSafeEqual(expected, token.slice(SID_LENGTH + 1))) return null;
  return { sid, trap };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Hashes a visitor IP so the raw address is never stored.
 * Keyed with a secret salt, so the hash can't be reversed by trying every IPv4 address.
 */
export async function hashIp(salt: string, ip: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(`ip:${salt}`),
    new TextEncoder().encode(ip),
  );
  return [...new Uint8Array(signature).slice(0, 8)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
