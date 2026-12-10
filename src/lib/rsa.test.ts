import { describe, expect, it } from "vitest";
import { constants, generateKeyPairSync, privateDecrypt, publicEncrypt } from "node:crypto";
import { decryptBytes, encryptRSA, parsePrivateKey, parsePublicKey, publicKeyDer } from "./rsa";
import { b64ToBytes, bytesToB64, utf8Decode } from "./bytes";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const spkiPem = publicKey.export({ type: "spki", format: "pem" }).toString();
const spkiB64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const pkcs1PubPem = publicKey.export({ type: "pkcs1", format: "pem" }).toString();
const pkcs8Pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const pkcs1PrivPem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();

describe("rsa", () => {
  it("parses SPKI (PEM and bare Base64) and PKCS#1 public keys", () => {
    for (const t of [spkiPem, spkiB64, `"${spkiB64}"`]) {
      const k = parsePublicKey(t);
      expect(k.bits).toBe(2048);
      expect(k.e).toBe(65537n);
      expect(k.javaCompatible).toBe(true);
    }
    expect(parsePublicKey(pkcs1PubPem).javaCompatible).toBe(false);
  });

  it("rejects private keys in the public key parser", () => {
    expect(() => parsePublicKey(pkcs8Pem)).toThrow(/PRIVATE/);
  });

  it("encrypts with valid PKCS#1 v1.5 padding (checked with raw RSA in Node)", () => {
    const c = encryptRSA("111111 héllo", parsePublicKey(spkiB64));
    expect(b64ToBytes(c).length).toBe(256);
    const em = privateDecrypt({ key: privateKey, padding: constants.RSA_NO_PADDING }, Buffer.from(c, "base64"));
    expect(em[0]).toBe(0);
    expect(em[1]).toBe(2);
    const sep = em.indexOf(0, 2);
    expect(sep).toBeGreaterThanOrEqual(10);
    expect(em.subarray(sep + 1).toString("utf8")).toBe("111111 héllo");
  });

  it("decrypts what Node (Java-equivalent PKCS1Padding) encrypted, with PKCS#8 and PKCS#1 keys", () => {
    const c = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from("password@2026")).toString("base64");
    for (const pem of [pkcs8Pem, pkcs1PrivPem]) {
      expect(utf8Decode(decryptBytes(c, parsePrivateKey(pem)))).toBe("password@2026");
    }
  });

  it("round-trips and rebuilds the public key from the private key", () => {
    const priv = parsePrivateKey(pkcs8Pem);
    expect(bytesToB64(publicKeyDer(priv))).toBe(spkiB64);
    const c = encryptRSA("round trip", priv);
    expect(utf8Decode(decryptBytes(c, priv))).toBe("round trip");
  });

  it("explains a wrong key", () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const c = encryptRSA("x", parsePublicKey(spkiPem));
    expect(() => decryptBytes(c, parsePrivateKey(other))).toThrow(/Wrong|padding|fit/);
  });
});
