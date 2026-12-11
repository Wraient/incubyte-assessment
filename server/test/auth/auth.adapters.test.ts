import { describe, expect, it } from "vitest";
import {
  BcryptHasher,
  JwtTokenSigner,
} from "../../src/modules/auth/auth.adapters";

describe("BcryptHasher", () => {
  it("hashes and verifies, rejects wrong passwords", async () => {
    const hasher = new BcryptHasher();
    const hash = await hasher.hash("secret123");
    expect(hash).not.toBe("secret123");
    expect(await hasher.verify("secret123", hash)).toBe(true);
    expect(await hasher.verify("wrong-password", hash)).toBe(false);
  });
});

describe("JwtTokenSigner", () => {
  const signer = new JwtTokenSigner("unit-test-secret-at-least-32-characters");

  it("round-trips claims", () => {
    const token = signer.sign({
      sub: "user-1",
      email: "a@example.com",
      role: "admin",
    });
    expect(signer.verify(token)).toEqual({
      sub: "user-1",
      email: "a@example.com",
      role: "admin",
    });
  });

  it("rejects tampered, garbage, and wrong-secret tokens", () => {
    const token = signer.sign({
      sub: "user-1",
      email: "a@example.com",
      role: "user",
    });
    const tampered = `${token.slice(0, -1)}x`;
    expect(() => signer.verify(tampered)).toThrow();
    expect(() => signer.verify("not-a-jwt")).toThrow();
    const other = new JwtTokenSigner("another-secret-at-least-32-characters");
    expect(() => other.verify(token)).toThrow();
  });
});
