import { describe, expect, it } from "vitest";
import { createHmac, createPublicKey, generateKeyPairSync, sign, constants, type KeyObject } from "node:crypto";
import { claims, cleanToken, decodeJwt, detectJwt, ecdsaDerToRaw, jsonError, signJwt, timeStatus, verifyJwt } from "./jwt";
import { SAMPLE_JWT, SAMPLE_SECRET } from "./jwtSample";
import { duration, relative } from "./fmt";

const b64u = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const nowS = NOW / 1000;

function make(alg: string, payload: object, signer: (input: string) => Buffer, extraHeader: object = {}) {
  const input = b64u(JSON.stringify({ alg, typ: "JWT", ...extraHeader })) + "." + b64u(JSON.stringify(payload));
  return input + "." + signer(input).toString("base64url");
}

describe("jwt decode", () => {
  it("decodes the sample and finds the claims", () => {
    const d = decodeJwt(SAMPLE_JWT);
    expect(d.alg).toBe("HS256");
    expect(d.payloadIsJson).toBe(true);
    const c = claims(d.payload, NOW);
    expect(c.slice(0, 7).map((x) => x.key)).toEqual(["iss", "sub", "aud", "exp", "nbf", "iat", "jti"]);
    expect(c.find((x) => x.key === "exp")!.time!.utc).toBe("2100-01-01 00:00:00 UTC");
    expect(c.find((x) => x.key === "roles")!.text).toBe('["customer","mobile"]');
  });

  it("accepts Bearer prefixes, quotes and line breaks", () => {
    expect(cleanToken(`Authorization: Bearer "${SAMPLE_JWT.slice(0, 40)}\n${SAMPLE_JWT.slice(40)}"`)).toBe(SAMPLE_JWT);
  });

  it("explains what is wrong", () => {
    expect(() => decodeJwt("abc.def")).toThrow(/3 parts.*2/);
    expect(() => decodeJwt("a.b.c.d.e")).toThrow(/JWE/);
    expect(() => decodeJwt(b64u("{nope") + ".e30.")).toThrow(/header \(part 1\) is not JSON. Line 1, column 2/);
    expect(() => decodeJwt(b64u('{"typ":"JWT"}') + ".e30.")).toThrow(/no "alg"/);
    expect(() => decodeJwt("eyJhbGciOiJIUzI1NiJ9.e30*.x")).toThrow(/payload \(part 2\) contains "\*"/);
  });

  it("gives line and column for JSON errors", () => {
    const t = '{\n  "a": 1,\n  "b": }';
    try { JSON.parse(t); } catch (e) { expect(jsonError(t, e)).toMatch(/^Line 3, column 8/); }
  });
});

describe("jwt times", () => {
  it("formats durations and relative times", () => {
    expect(duration(7200)).toBe("2 h");
    expect(duration(3 * 86400 + 5)).toBe("3 days");
    expect(duration(59)).toBe("59 s");
    expect(duration(86399)).toBe("23 h 59 min");
    expect(duration(26 * 3600 + 120)).toBe("1 day 2 h");
    expect(duration(12 * 86400)).toBe("12 days");
    expect(duration(9 * 365 * 86400 + 362 * 86400)).toBe("9 years 11 months");
    expect(relative(NOW + 7200_000, NOW)).toBe("in 2 h");
    expect(relative(NOW - 3 * 86400_000, NOW)).toBe("3 days ago");
  });

  it("reports valid, expired and not yet valid", () => {
    expect(timeStatus({ exp: nowS + 7200 }, NOW)).toEqual({ status: "valid", note: "expires in 2 h" });
    expect(timeStatus({ exp: nowS - 3 * 86400 }, NOW)).toEqual({ status: "expired", note: "expired 3 days ago" });
    expect(timeStatus({ nbf: nowS + 600, exp: nowS + 7200 }, NOW).status).toBe("not-yet");
    expect(timeStatus({ sub: "x" }, NOW).status).toBe("no-exp");
  });

  it("detects tokens on the home page", () => {
    expect(detectJwt(SAMPLE_JWT, NOW)).toEqual({ score: 0.95, note: expect.stringMatching(/^JWT signed with HS256, expires in 73 years/) });
    expect(detectJwt("eyJhbGciOiJub25lIn0." + b64u(JSON.stringify({ exp: nowS - 60 })) + ".", NOW)!.note).toBe("Unsigned JWT (alg none), expired 1 min ago");
    expect(detectJwt("eyJ.not.ajwt")).toBeNull();
    expect(detectJwt("hello world")).toBeNull();
  });
});

describe("jwt verify", () => {
  const payload = { sub: "42", exp: nowS + 3600 };

  it("verifies HS256/384/512 with text, Base64 and hex secrets", async () => {
    expect((await verifyJwt(decodeJwt(SAMPLE_JWT), SAMPLE_SECRET)).state).toBe("verified");
    expect((await verifyJwt(decodeJwt(SAMPLE_JWT), "wrong")).state).toBe("invalid");
    expect((await verifyJwt(decodeJwt(SAMPLE_JWT), "")).state).toBe("unchecked");
    expect((await verifyJwt(decodeJwt(SAMPLE_JWT), Buffer.from(SAMPLE_SECRET).toString("base64"), "base64")).state).toBe("verified");
    expect((await verifyJwt(decodeJwt(SAMPLE_JWT), Buffer.from(SAMPLE_SECRET).toString("hex"), "hex")).state).toBe("verified");
    for (const bits of ["384", "512"]) {
      const t = make("HS" + bits, payload, (i) => createHmac("sha" + bits, "k".repeat(64)).update(i).digest());
      expect((await verifyJwt(decodeJwt(t), "k".repeat(64))).state).toBe("verified");
    }
  });

  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const spkiPem = (k: KeyObject) => k.export({ type: "spki", format: "pem" }).toString();

  it("verifies RS256 and PS256 with PEM, Base64 SPKI, JWK, JWKS and the private key", async () => {
    const rs = make("RS256", payload, (i) => sign("sha256", Buffer.from(i), rsa.privateKey), { kid: "k2" });
    const ps = make("PS384", payload, (i) => sign("sha384", Buffer.from(i), { key: rsa.privateKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 48 }));
    const jwk = rsa.publicKey.export({ format: "jwk" });
    const keys = [
      spkiPem(rsa.publicKey),
      rsa.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
      rsa.publicKey.export({ type: "pkcs1", format: "pem" }).toString(),
      JSON.stringify(jwk),
      JSON.stringify({ keys: [{ ...jwk, kid: "k1", n: "AQAB" }, { ...jwk, kid: "k2" }] }),
      rsa.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    ];
    for (const k of keys) expect((await verifyJwt(decodeJwt(rs), k)).state).toBe("verified");
    expect((await verifyJwt(decodeJwt(ps), spkiPem(rsa.publicKey))).state).toBe("verified");
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    expect((await verifyJwt(decodeJwt(rs), spkiPem(other.publicKey))).state).toBe("invalid");
  });

  it("verifies ES256 and ES384 (raw r||s) and handles DER signatures", async () => {
    for (const [alg, curve, hash] of [["ES256", "P-256", "sha256"], ["ES384", "P-384", "sha384"]] as const) {
      const ec = generateKeyPairSync("ec", { namedCurve: curve });
      const t = make(alg, payload, (i) => sign(hash, Buffer.from(i), { key: ec.privateKey, dsaEncoding: "ieee-p1363" }));
      expect((await verifyJwt(decodeJwt(t), spkiPem(ec.publicKey))).state).toBe("verified");
      expect((await verifyJwt(decodeJwt(t), JSON.stringify(ec.publicKey.export({ format: "jwk" })))).state).toBe("verified");
      const derT = make(alg, payload, (i) => sign(hash, Buffer.from(i), { key: ec.privateKey, dsaEncoding: "der" }));
      const r = await verifyJwt(decodeJwt(derT), spkiPem(ec.publicKey));
      expect(r.state).toBe("verified");
      expect(r.message).toMatch(/DER-encoded/);
    }
    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const t = make("ES256", payload, (i) => sign("sha256", Buffer.from(i), { key: ec.privateKey, dsaEncoding: "ieee-p1363" }));
    expect((await verifyJwt(decodeJwt(t), spkiPem(rsa.publicKey))).state).toBe("error");
  });

  it("reads certificates as keys and handles alg none", async () => {
    const cert = createPublicKey(spkiPem(rsa.publicKey));
    expect(cert.asymmetricKeyType).toBe("rsa");
    const none = "eyJhbGciOiJub25lIn0." + b64u('{"a":1}') + ".";
    expect((await verifyJwt(decodeJwt(none), "")).message).toMatch(/Unsigned/);
  });

  it("converts DER ECDSA signatures with leading zeros", () => {
    const der = Uint8Array.from([0x30, 0x08, 0x02, 0x03, 0x00, 0x80, 0x01, 0x02, 0x01, 0x05]);
    expect(Array.from(ecdsaDerToRaw(der, 2)!)).toEqual([0x80, 0x01, 0x00, 0x05]);
  });
});

describe("jwt encode", () => {
  it("signs HS256 exactly like Node", () => {
    const t = signJwt('{"typ":"JWT"}', '{"sub":"1"}', "HS256", new TextEncoder().encode("s3cret"));
    const [h, p, s] = t.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ typ: "JWT", alg: "HS256" });
    expect(s).toBe(createHmac("sha256", "s3cret").update(h + "." + p).digest("base64url"));
  });

  it("round-trips through verify and supports none", async () => {
    const t = signJwt('{"alg":"HS256"}', '{"exp":1}', "HS512", new TextEncoder().encode("k"));
    expect((await verifyJwt(decodeJwt(t), "k")).state).toBe("verified");
    expect(signJwt("{}", "{}", "none", new Uint8Array()).endsWith(".")).toBe(true);
    expect(() => signJwt("{", "{}", "HS256", new Uint8Array())).toThrow(/^Header: Line 1/);
    expect(() => signJwt("{}", '{"a":}', "HS256", new Uint8Array())).toThrow(/^Payload: Line 1, column 6/);
  });
});
