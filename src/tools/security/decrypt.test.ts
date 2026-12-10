import { describe, expect, it } from "vitest";
import { constants, generateKeyPairSync, publicEncrypt } from "node:crypto";
import { cipherLines, decryptLines, detectRsaDecrypt } from "./decrypt";
import { parsePrivateKey } from "../../lib/rsa";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const enc = (b: Buffer | string) => publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(b)).toString("base64");

describe("rsa decrypt", () => {
  it("decrypts a batch with per-line results, UTF-8 or hex", () => {
    const key = parsePrivateKey(pem);
    const text = `${enc("111111")}\n\n  "${enc("សួស្តី")}",\n${enc(Buffer.from([0xff, 0x00, 0xfe]))}\nnot-base64!\n${enc("x").slice(0, 100)}`;
    const rows = decryptLines(text, key);
    expect(rows.map((r) => r.line)).toEqual([1, 3, 4, 5, 6]);
    expect(rows[0]).toMatchObject({ ok: true, out: "111111", utf8: true, bytes: 6 });
    expect(rows[1].out).toBe("សួស្តី");
    expect(rows[2]).toMatchObject({ ok: true, out: "ff00fe", utf8: false });
    expect(rows[3]).toMatchObject({ ok: false, error: expect.stringMatching(/not valid Base64/) });
    expect(rows[4].error).toMatch(/expects 256 bytes/);
  });

  it("reports a wrong key", () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" }).toString();
    const [row] = decryptLines(enc("hello"), parsePrivateKey(other));
    expect(row.ok).toBe(false);
    expect(row.error).toMatch(/Wrong private key|does not fit/);
  });

  it("keeps line numbers and strips code quotes", () => {
    expect(cipherLines('"abc",\n\n  def  ')).toEqual([{ line: 1, value: "abc" }, { line: 3, value: "def" }]);
  });

  it("detects private keys and ciphertext", () => {
    expect(detectRsaDecrypt(pem)).toEqual({ score: 0.8, note: "RSA 2048-bit private key: decrypt values with it" });
    const b64 = privateKey.export({ type: "pkcs1", format: "der" }).toString("base64");
    expect(detectRsaDecrypt(b64)!.score).toBe(0.8);
    expect(detectRsaDecrypt(enc("x"))).toEqual({ score: 0.45, note: "Looks like RSA ciphertext (2048-bit key)" });
    expect(detectRsaDecrypt(publicKey.export({ type: "spki", format: "pem" }).toString())).toBeNull();
    expect(detectRsaDecrypt("A".repeat(300))).toBeNull();
  });
});
