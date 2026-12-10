import { describe, expect, it } from "vitest";
import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { generateRsaPair, keyFormats, kotlinSnippet, testPair } from "./keygen";
import { parsePrivateKey, parsePublicKey } from "../../lib/rsa";

describe("keygen", () => {
  it("generates a pair with WebCrypto in every format", async () => {
    const pair = await generateRsaPair(1024);
    const f = keyFormats(pair);
    expect(parsePublicKey(f.publicB64)).toMatchObject({ bits: 1024, e: 65537n, javaCompatible: true });
    expect(f.publicB64).not.toMatch(/\s/);
    expect(f.publicPem).toMatch(/^-----BEGIN PUBLIC KEY-----\n[\s\S]+\n-----END PUBLIC KEY-----$/);
    expect(parsePrivateKey(f.privatePem).format).toMatch(/PKCS#8/);
    expect(parsePrivateKey(f.privatePkcs1Pem).format).toMatch(/PKCS#1/);
    expect(parsePublicKey(f.publicPkcs1Pem).format).toMatch(/PKCS#1/);
    expect(testPair(f).ok).toBe(true);
  });

  it("PKCS#1 variants match what Node (OpenSSL) exports", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
    const f = keyFormats({
      spki: new Uint8Array(publicKey.export({ type: "spki", format: "der" })),
      pkcs8: new Uint8Array(privateKey.export({ type: "pkcs8", format: "der" })),
    });
    expect(f.publicPkcs1Pem).toBe(publicKey.export({ type: "pkcs1", format: "pem" }).toString().trim());
    expect(f.privatePkcs1Pem).toBe(privateKey.export({ type: "pkcs1", format: "pem" }).toString().trim());
    expect(createPublicKey(f.publicPem).asymmetricKeyType).toBe("rsa");
    expect(createPrivateKey(f.privatePem).asymmetricKeyType).toBe("rsa");
  });

  it("notices keys that are not a pair", () => {
    const a = generateKeyPairSync("rsa", { modulusLength: 1024 });
    const b = generateKeyPairSync("rsa", { modulusLength: 1024 });
    const r = testPair({ publicB64: a.publicKey.export({ type: "spki", format: "der" }).toString("base64"), privateB64: b.privateKey.export({ type: "pkcs8", format: "der" }).toString("base64") });
    expect(r.ok).toBe(false);
  });

  it("puts the public key in the Kotlin snippet", () => {
    expect(kotlinSnippet("MIIBxyz")).toContain('const val PUBLIC_KEY = "MIIBxyz"');
  });
});
