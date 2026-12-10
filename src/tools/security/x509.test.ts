import { describe, expect, it } from "vitest";
import { X509Certificate, createPublicKey, generateKeyPairSync } from "node:crypto";
import { asn1Tree, firstCertificate, inspect, nameString, parseCertificate, publicKeyOf, type TreeNode } from "./x509";
import { pemBlocks } from "../../lib/asn1";
import { parsePublicKey } from "../../lib/rsa";

// Generated with: openssl req -x509 -newkey rsa:2048 -nodes -subj "/CN=test.example/O=Test"
//   -addext "subjectAltName=DNS:test.example,DNS:www.test.example" -days 365 -keyout /dev/null
const RSA_CERT = `-----BEGIN CERTIFICATE-----
MIIDNzCCAh+gAwIBAgIUUIme6jmEUJ4iGBIGyddbi2etuqUwDQYJKoZIhvcNAQEL
BQAwJjEVMBMGA1UEAwwMdGVzdC5leGFtcGxlMQ0wCwYDVQQKDARUZXN0MB4XDTI2
MTIxMDAyNTAzMFoXDTI3MTIxMDAyNTAzMFowJjEVMBMGA1UEAwwMdGVzdC5leGFt
cGxlMQ0wCwYDVQQKDARUZXN0MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKC
AQEApdVaJzvKZlmmPyThAdr0vpEuSqmlaqMOYLxEKlEN85g6pd8WXHVsZwiBQorD
fsQZk/kbbdZtFgXipbquziuXudW4lpZMSC+dP8tYg+Bdu7lg2rlUGDt6+/Aa5IGe
jR5Hw9RFe0ATAoIYYyTICXyPdC9/8cXSintL2N3w2jbC/o43OM4kXa7JdbxWVoga
KKDz9FJlPDIuevD2sJMImaG0a2KRJwVXjHkxNUBHXWqPzDYIPEw9R08qLOK37BKI
Hgvy/ZA7M+pcFzlcCybbWTvzBC+fpwMUf8af8crlclwpNWnrViO+Z+BFWFCGcsF/
ttsgE49j/q+Zg82gKenKehYrrwIDAQABo10wWzAdBgNVHQ4EFgQUni5Rs2T0xZSO
6npeycBW+8afADEwDwYDVR0TAQH/BAUwAwEB/zApBgNVHREEIjAgggx0ZXN0LmV4
YW1wbGWCEHd3dy50ZXN0LmV4YW1wbGUwDQYJKoZIhvcNAQELBQADggEBAGhjnHN4
EL9yJ+pP0P/kWhdyQl5SduVsnoqX1NfBGFO8kTNFr0+BAsu4MKw3PNOnvkCYhQmq
u/CI9tjgKsTEzpgChfM3FJGu+s9cLYpT1hUoi47FwL82rUUEdcG4xBxA6W6MxHxd
cDz+AKmjEgW5PGVSUwbnR7MO1Qa/DqgN/5ZECgN7/cqJHFcvxVPcviWq73E9VzQI
JpQoiLtI5i38OBjPd9fOAyH7KdkaPZfsIrMPGBpyFG2y4lBjChdshYedKS3UidQt
8LLXacWiG8S5Di/TW/Jzu0LHllLhDRvpgWoxfhMI1Nkj1eub7n95BJIGLqmp2UT0
ONGavP7ods2l/xA=
-----END CERTIFICATE-----`;

// openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -subj "/CN=ec.test.example/O=Test EC/C=KH"
//   -addext "subjectAltName=DNS:ec.test.example,IP:10.0.0.1,email:ops@test.example"
//   -addext "keyUsage=critical,digitalSignature,keyAgreement" -addext "extendedKeyUsage=serverAuth,clientAuth"
//   -addext "basicConstraints=critical,CA:FALSE"
const EC_CERT = `-----BEGIN CERTIFICATE-----
MIICBzCCAa6gAwIBAgIUUbJJpk5xuaIOxyq18RMneKPmF4gwCgYIKoZIzj0EAwIw
OTEYMBYGA1UEAwwPZWMudGVzdC5leGFtcGxlMRAwDgYDVQQKDAdUZXN0IEVDMQsw
CQYDVQQGEwJLSDAeFw0yNjEyMTAwMjUwMzlaFw0yNzEyMTAwMjUwMzlaMDkxGDAW
BgNVBAMMD2VjLnRlc3QuZXhhbXBsZTEQMA4GA1UECgwHVGVzdCBFQzELMAkGA1UE
BhMCS0gwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAATcS0bu9UGtDeMXAlA44BZ4
rMPVKKeLiKAPh+kmH0+2rPGCVlTYxLI3nWPDTb4vNReBbjhOcAmPDj4w79uO6WUr
o4GTMIGQMB0GA1UdDgQWBBRtQ1MAB22+N5A+9SkFVru77MxXczAyBgNVHREEKzAp
gg9lYy50ZXN0LmV4YW1wbGWHBAoAAAGBEG9wc0B0ZXN0LmV4YW1wbGUwDgYDVR0P
AQH/BAQDAgOIMB0GA1UdJQQWMBQGCCsGAQUFBwMBBggrBgEFBQcDAjAMBgNVHRMB
Af8EAjAAMAoGCCqGSM49BAMCA0cAMEQCIFE5971xmR2OTjWFCClULO25UMEyFQpd
NxI9LBSyaRhkAiBFov1jdqrIaErRjvbAeJ6JXQBL6a4n/zyBl+XyRGJVkQ==
-----END CERTIFICATE-----`;

// openssl req -new -subj "/CN=csr.test.example/O=Test" -addext "subjectAltName=DNS:csr.test.example"
const CSR = `-----BEGIN CERTIFICATE REQUEST-----
MIICnTCCAYUCAQAwKjEZMBcGA1UEAwwQY3NyLnRlc3QuZXhhbXBsZTENMAsGA1UE
CgwEVGVzdDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAMS+KgQscO7U
d28VXMJxISP8uKUoUdH7hHw9o4uInTJ+wc0mMFO/+yMnhuqbYqZ4I6tlUxALum5k
dEM5/o0ZvtS7DtBE8oQhui7H5kY1XZY5xLtxa8bKuvxETW50Jsy4Q4q2TvV7mSJw
32EpYlQmtNZbI6P0aE5B5tgkGKl21j2DM7N/MEkNhc1c77xXkiB1DhnnKZoetpEx
eoqcMXyB1rmFfXzaR2ZZCE7eR0SEte5loueJsgU+chIGyU9syo2cvV72qSEb0//0
WumyhZhnDLS+F1slxJfbQlVvy5/tky3jeqWe+tddEJ72T1JlEGUCexTgjF/AKjuz
05QtpKoL5e0CAwEAAaAuMCwGCSqGSIb3DQEJDjEfMB0wGwYDVR0RBBQwEoIQY3Ny
LnRlc3QuZXhhbXBsZTANBgkqhkiG9w0BAQsFAAOCAQEAFFYJk8w36q2WduiiOGiS
xvayVrLZrqZO7OPrA6OW7mEqXYW9B94ShUsAyxe4WBEBhvefamjqDwGYObS7XoOY
wTR/WOG9rgfpbGLqCuMVDVlm/OJe0Mmpf5dOnhvsV7VXSZiWGv2RZdOZy1zEewIP
khWfLIa0CcXs+Wl5pWOib0MUmiDmaETu5LaiVqtN/o4GhJDRhXzQRAfUWo+yZf++
FobrTKNOPU7BEQUjTlHpiXZ2phaLMIsKucG/+yB8u6Um9Dyjn9CNpaZdqJBI5HCk
dFu1StEXwjmnsMN4tjisfFmGLeZULuvHZZwsGFDsPjLuXUuNP8zBeU91EdxeSRSY
+g==
-----END CERTIFICATE REQUEST-----`;

// openssl ecparam -name secp384r1 -genkey -noout
const EC384_KEY = `-----BEGIN EC PRIVATE KEY-----
MIGkAgEBBDAyBsCksyTnLN5us3BalZAth9cHPyNI2ZwTQTcbAdw96idbWST0A9tI
yI+Ief7vi9GgBwYFK4EEACKhZANiAASa4LoE8AlhJw0dNDG+ylOJUqyAMnDUmI+Q
1jpyWtmMZIbmZTVC1PjjnF4JAUi1/BVWWVxl/4EGTbTKoDMBvm9mU9beKcWnpa/t
yg74AAigBmKBIf1Qv6sNJojIjLLvYtE=
-----END EC PRIVATE KEY-----`;

const der = (pem: string) => pemBlocks(pem)[0].der;
const ossl = (s: string) => s.split("\n").join(", ");

describe("x509 certificates", () => {
  for (const [name, pem] of [["RSA", RSA_CERT], ["EC", EC_CERT]] as const) {
    it(`reads the ${name} certificate like Node's X509Certificate`, () => {
      const ref = new X509Certificate(pem);
      const c = parseCertificate(der(pem));
      expect(c.version).toBe(3);
      expect(nameString(c.subject)).toBe(ossl(ref.subject));
      expect(nameString(c.issuer)).toBe(ossl(ref.issuer));
      expect(c.serialHex.replace(/:/g, "")).toBe(ref.serialNumber.toUpperCase());
      expect(c.notBefore.getTime()).toBe(new Date(ref.validFrom).getTime());
      expect(c.notAfter.getTime()).toBe(new Date(ref.validTo).getTime());
      expect(c.sha256).toBe(ref.fingerprint256);
      expect(c.sha1).toBe(ref.fingerprint);
      expect(c.san.join(", ")).toBe(ref.subjectAltName?.replace("IP Address:", "IP:"));
      expect(c.basicConstraints?.ca).toBe(ref.ca);
      expect(c.selfSigned).toBe(true);
      expect(Buffer.from(c.key.spki!).toString("base64")).toBe(ref.publicKey.export({ type: "spki", format: "der" }).toString("base64"));
    });
  }

  it("names algorithms, key sizes and extensions", () => {
    const r = parseCertificate(der(RSA_CERT));
    expect(r.sigAlg).toBe("sha256WithRSAEncryption");
    expect(r.key.summary).toBe("RSA 2048 bits");
    expect(r.key.exponent).toBe(65537n);
    expect(r.san).toEqual(["DNS:test.example", "DNS:www.test.example"]);
    expect(r.subject.map((a) => a.label)).toEqual(["Common name", "Organization"]);
    expect(r.ski).toMatch(/^([0-9A-F]{2}:){19}[0-9A-F]{2}$/);

    const e = parseCertificate(der(EC_CERT));
    expect(e.sigAlg).toBe("ecdsa-with-SHA256");
    expect(e.key).toMatchObject({ type: "EC", curve: "P-256", bits: 256 });
    expect(e.keyUsage).toEqual(["digitalSignature", "keyAgreement"]);
    expect(e.extKeyUsage).toEqual(["serverAuth", "clientAuth"]);
    expect(e.basicConstraints).toEqual({ ca: false, pathLen: null });
    expect(e.san).toEqual(["DNS:ec.test.example", "IP:10.0.0.1", "email:ops@test.example"]);
    expect(e.extensions.find((x) => x.name === "keyUsage")?.critical).toBe(true);
  });

  it("extracts the public key in the form RSA encrypt accepts", () => {
    const { blocks } = inspect(RSA_CERT);
    const pub = publicKeyOf(blocks[0])!;
    expect(pub.rsa).toBe(true);
    expect(pub.pem).toMatch(/^-----BEGIN PUBLIC KEY-----/);
    expect(parsePublicKey(pub.b64).bits).toBe(2048);
  });

  it("reads a chain and bare Base64 DER", () => {
    const { blocks } = inspect(RSA_CERT + "\n\nsome text in between\n" + EC_CERT);
    expect(blocks.map((b) => b.kind)).toEqual(["certificate", "certificate"]);
    expect(blocks[1].line).toBeGreaterThan(10);
    const b64 = RSA_CERT.replace(/-----[A-Z ]+-----|\s/g, "");
    const bare = inspect(b64).blocks[0];
    expect(bare.kind).toBe("certificate");
    expect(bare.cert!.sha256).toBe(new X509Certificate(RSA_CERT).fingerprint256);
  });

  it("finds the first certificate quickly for detect()", () => {
    expect(firstCertificate("junk " + EC_CERT)?.subject[0].value).toBe("ec.test.example");
    expect(firstCertificate("-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----")).toBeNull();
  });
});

describe("x509 other blocks", () => {
  it("reads a CSR with its requested SAN", () => {
    const b = inspect(CSR).blocks[0];
    expect(b.kind).toBe("csr");
    expect(nameString(b.csr!.subject)).toBe("CN=csr.test.example, O=Test");
    expect(b.csr!.san).toEqual(["DNS:csr.test.example"]);
    expect(b.key!.summary).toBe("RSA 2048 bits");
  });

  it("reads RSA private keys (PKCS#8 and PKCS#1) and derives the public key", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
    const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
    for (const type of ["pkcs8", "pkcs1"] as const) {
      const b = inspect(privateKey.export({ type, format: "pem" }).toString()).blocks[0];
      expect(b.kind).toBe("private-key");
      expect(b.format).toBe(type === "pkcs8" ? "PKCS#8" : "PKCS#1");
      expect(b.key!.bits).toBe(1024);
      expect(publicKeyOf(b)!.b64).toBe(spki);
    }
    const pk1 = inspect(publicKey.export({ type: "pkcs1", format: "pem" }).toString()).blocks[0];
    expect(pk1).toMatchObject({ kind: "public-key", format: "PKCS#1" });
    expect(publicKeyOf(pk1)!.b64).toBe(spki);
  });

  it("reads EC keys (SEC1 and PKCS#8) and rebuilds the SPKI", () => {
    const b = inspect(EC384_KEY).blocks[0];
    expect(b).toMatchObject({ kind: "private-key", format: "SEC1" });
    expect(b.key).toMatchObject({ curve: "P-384", bits: 384 });
    const ref = createPublicKey(EC384_KEY).export({ type: "spki", format: "der" }).toString("base64");
    expect(publicKeyOf(b)!.b64).toBe(ref);

    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const p8 = inspect(privateKey.export({ type: "pkcs8", format: "pem" }).toString()).blocks[0];
    expect(p8.key).toMatchObject({ type: "EC", curve: "P-256" });
    expect(publicKeyOf(p8)!.b64).toBe(publicKey.export({ type: "spki", format: "der" }).toString("base64"));
    const pub = inspect(publicKey.export({ type: "spki", format: "pem" }).toString()).blocks[0];
    expect(pub.key!.summary).toBe("EC P-256");
  });

  it("reads Ed25519 keys and encrypted PKCS#8", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    expect(inspect(publicKey.export({ type: "spki", format: "pem" }).toString()).blocks[0].key!.type).toBe("Ed25519");
    expect(inspect(privateKey.export({ type: "pkcs8", format: "pem" }).toString()).blocks[0].key!.type).toBe("Ed25519");
    const enc = privateKey.export({ type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: "x" }).toString();
    const b = inspect(enc).blocks[0];
    expect(b.kind).toBe("encrypted-key");
    expect(b.encrypted!.scheme).toBe("PBES2");
    expect(b.encrypted!.details.join(" ")).toMatch(/PBKDF2.*aes256-CBC/s);
  });

  it("reports clear errors", () => {
    expect(inspect("hello world!").error).toMatch(/neither/);
    expect(inspect("hello world").error).toMatch(/not to DER/);
    expect(inspect("-----BEGIN CERTIFICATE-----\nMIIB").error).toMatch(/no matching END/);
    expect(inspect("-----BEGIN CERTIFICATE-----\n%%\n-----END CERTIFICATE-----").blocks[0].error).toMatch(/Line 1: .*not valid Base64/);
    expect(inspect("-----BEGIN CERTIFICATE-----\nMAMCAQE=\n-----END CERTIFICATE-----").blocks[0].error).toBeTruthy();
    expect(inspect("").blocks).toEqual([]);
  });
});

describe("asn1 tree", () => {
  it("names tags, decodes OIDs and opens encapsulated DER", () => {
    const t = asn1Tree(der(EC_CERT));
    const all: TreeNode[] = [];
    const walk = (n: TreeNode) => { all.push(n); n.children.forEach(walk); };
    walk(t);
    expect(t.name).toBe("SEQUENCE");
    expect(all.some((n) => n.preview === "1.2.840.10045.4.3.2 ecdsa-with-SHA256")).toBe(true);
    expect(all.some((n) => n.name === "UTCTime" && n.preview.includes("2026"))).toBe(true);
    expect(all.some((n) => n.preview === '"ec.test.example"')).toBe(true);
    // the extension values are OCTET STRINGs that hold DER
    expect(all.filter((n) => n.encapsulated).length).toBeGreaterThanOrEqual(5);
  });
});
