import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { ALGOS, createHashers, detectHash, digestAll, findMatch, formatDigest, keyBytes, parseExpected } from "./hash";

const NODE: Record<string, string> = { md5: "md5", sha1: "sha1", sha224: "sha224", sha256: "sha256", sha384: "sha384", sha512: "sha512", "sha3-256": "sha3-256", "sha3-512": "sha3-512" };
const text = "The quick brown fox jumps over the lazy dog ✓";
const data = new TextEncoder().encode(text);

describe("hash", () => {
  it("matches Node for every algorithm", () => {
    const out = digestAll(data);
    expect(out.map((d) => d.algo.name)).toEqual(["MD5", "SHA-1", "SHA-224", "SHA-256", "SHA-384", "SHA-512", "SHA3-256", "SHA3-512"]);
    for (const d of out) expect(formatDigest(d.bytes, "hex")).toBe(createHash(NODE[d.algo.id]).update(text).digest("hex"));
  });

  it("matches Node for HMAC with text, hex and Base64 keys", () => {
    const key = Buffer.from("0b0b0b0b0b0b0b0b", "hex");
    for (const k of [keyBytes("0b0b 0b0b 0b0b 0b0b", "hex"), keyBytes(key.toString("base64"), "base64")]) {
      const out = digestAll(data, k);
      expect(out.map((d) => d.algo.name)).toEqual(["MD5", "SHA-1", "SHA-256", "SHA-384", "SHA-512"]);
      for (const d of out) expect(formatDigest(d.bytes, "base64")).toBe(createHmac(NODE[d.algo.id], key).update(text).digest("base64"));
    }
    expect(formatDigest(digestAll(data, keyBytes("secret", "text"))[2].bytes, "HEX")).toBe(createHmac("sha256", "secret").update(text).digest("hex").toUpperCase());
    expect(() => keyBytes("xyz", "hex")).toThrow(/not valid hex/);
  });

  it("hashes in chunks the same as in one go", () => {
    const big = new Uint8Array(300_000).map((_, i) => i * 7);
    const h = createHashers();
    for (let i = 0; i < big.length; i += 65536) h.update(big.subarray(i, i + 65536));
    expect(h.digest().map((d) => formatDigest(d.bytes, "hex"))).toEqual(digestAll(big).map((d) => formatDigest(d.bytes, "hex")));
  });

  it("finds the matching row in hex, upper hex, colon hex, prefixed or Base64", () => {
    const out = digestAll(data);
    const sha256 = createHash("sha256").update(text).digest();
    const forms = [sha256.toString("hex"), sha256.toString("hex").toUpperCase(), "sha256:" + sha256.toString("hex"),
      sha256.toString("hex").match(/../g)!.join(":"), sha256.toString("base64"), "  " + sha256.toString("hex") + "\n"];
    for (const f of forms) expect(ALGOS[findMatch(out, parseExpected(f))].name).toBe("SHA-256");
    expect(findMatch(out, parseExpected("deadbeef"))).toBe(-1);
    expect(parseExpected("")).toBeNull();
  });

  it("detects lone digests", () => {
    expect(detectHash(createHash("md5").update("").digest("hex"))!.note).toMatch(/MD5/);
    expect(detectHash("a".repeat(64))!.score).toBe(0.6);
    expect(detectHash("a".repeat(63))).toBeNull();
    expect(detectHash("hello")).toBeNull();
  });
});
