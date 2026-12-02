import { describe, expect, it } from "vitest";
import {
  base32,
  hashIp,
  issuePageTokens,
  issueToken,
  matchToken,
  newSessionId,
  SID_LENGTH,
  TOKEN_LENGTH,
  TRAP_CODES,
  type TrapKind,
} from "../src/token";

const SECRET = "test-secret";

describe("base32", () => {
  it("matches RFC 4648 vectors (lowercase, unpadded)", () => {
    const enc = (s: string) => base32(new TextEncoder().encode(s));
    expect(enc("")).toBe("");
    expect(enc("f")).toBe("my");
    expect(enc("foobar")).toBe("mzxw6ytboi");
  });
});

describe("session ids", () => {
  it("are 12 base32 chars and don't repeat", () => {
    const ids = new Set(Array.from({ length: 2000 }, newSessionId));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(/^[a-z2-7]{12}$/);
  });
});

describe("issueToken / matchToken", () => {
  it("round-trips every trap kind", async () => {
    const sid = newSessionId();
    for (const trap of Object.keys(TRAP_CODES) as TrapKind[]) {
      const token = await issueToken(SECRET, sid, trap);
      expect(token).toHaveLength(TOKEN_LENGTH);
      expect(await matchToken(SECRET, token)).toEqual({ sid, trap });
    }
  });

  it("gives each trap in a session a different token", async () => {
    const tokens = await issuePageTokens(SECRET, newSessionId());
    expect(new Set(Object.values(tokens)).size).toBe(4);
  });

  it("is deterministic for the same secret, session and trap", async () => {
    const sid = newSessionId();
    expect(await issueToken(SECRET, sid, "link")).toBe(await issueToken(SECRET, sid, "link"));
  });

  it("rejects a token signed with another secret", async () => {
    const token = await issueToken("other-secret", newSessionId(), "instruction");
    expect(await matchToken(SECRET, token)).toBeNull();
  });

  it("rejects a token whose trap code was swapped", async () => {
    const sid = newSessionId();
    const token = await issueToken(SECRET, sid, "link");
    const swapped = sid + TRAP_CODES.instruction + token.slice(SID_LENGTH + 1);
    expect(await matchToken(SECRET, swapped)).toBeNull();
  });

  it("rejects any single-character change", async () => {
    const token = await issueToken(SECRET, newSessionId(), "form");
    for (let i = 0; i < token.length; i++) {
      const c = token[i] === "a" ? "b" : "a";
      expect(await matchToken(SECRET, token.slice(0, i) + c + token.slice(i + 1))).toBeNull();
    }
  });

  it("rejects malformed input", async () => {
    for (const bad of ["", "short", "A".repeat(TOKEN_LENGTH), "1".repeat(TOKEN_LENGTH), "a".repeat(TOKEN_LENGTH + 1)]) {
      expect(await matchToken(SECRET, bad)).toBeNull();
    }
    expect(await matchToken(SECRET, 42 as unknown as string)).toBeNull();
  });

  it("rejects an unknown trap code", async () => {
    const sid = newSessionId();
    expect(await matchToken(SECRET, sid + "z" + "a".repeat(10))).toBeNull();
  });

  it("refuses to issue for a malformed session id", async () => {
    await expect(issueToken(SECRET, "abc", "link")).rejects.toThrow();
  });
});

describe("hashIp", () => {
  it("is stable, salted and never contains the IP", async () => {
    const a = await hashIp("salt-1", "203.0.113.7");
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(await hashIp("salt-1", "203.0.113.7")).toBe(a);
    expect(await hashIp("salt-2", "203.0.113.7")).not.toBe(a);
    expect(await hashIp("salt-1", "203.0.113.8")).not.toBe(a);
  });
});
