/** RSA key pair generation (WebCrypto) and the key formats Java/Kotlin and OpenSSL use. */
import { toPem } from "../../lib/asn1";
import { bytesToB64, bytesToHex, utf8Decode } from "../../lib/bytes";
import { decryptBytes, encryptRSA, parsePrivateKey, parsePublicKey } from "../../lib/rsa";
import { pkcs8ToPkcs1, spkiToPkcs1 } from "./der";

export const KEY_SIZES = [1024, 2048, 3072, 4096] as const;
export type KeySize = (typeof KEY_SIZES)[number];

export interface KeyPair {
  bits: number;
  /** X.509 SubjectPublicKeyInfo DER (X509EncodedKeySpec) */
  spki: Uint8Array;
  /** PKCS#8 DER (PKCS8EncodedKeySpec) */
  pkcs8: Uint8Array;
  ms: number;
}

export async function generateRsaPair(bits: number): Promise<KeyPair> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("WebCrypto is not available in this browser, so keys cannot be generated here.");
  const t0 = performance.now();
  const pair = await subtle.generateKey(
    { name: "RSA-OAEP", modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["encrypt", "decrypt"],
  );
  const spki = new Uint8Array(await subtle.exportKey("spki", pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle.exportKey("pkcs8", pair.privateKey));
  return { bits, spki, pkcs8, ms: Math.round(performance.now() - t0) };
}

export interface KeyFormats {
  publicB64: string;
  publicPem: string;
  publicPkcs1Pem: string;
  privateB64: string;
  privatePem: string;
  privatePkcs1Pem: string;
}

export function keyFormats(p: Pick<KeyPair, "spki" | "pkcs8">): KeyFormats {
  return {
    publicB64: bytesToB64(p.spki),
    publicPem: toPem(p.spki, "PUBLIC KEY"),
    publicPkcs1Pem: toPem(spkiToPkcs1(p.spki), "RSA PUBLIC KEY"),
    privateB64: bytesToB64(p.pkcs8),
    privatePem: toPem(p.pkcs8, "PRIVATE KEY"),
    privatePkcs1Pem: toPem(pkcs8ToPkcs1(p.pkcs8), "RSA PRIVATE KEY"),
  };
}

/** Encrypts a random value with the public key (PKCS#1 v1.5, like Kotlin) and decrypts it with the private key. */
export function testPair(f: Pick<KeyFormats, "publicB64" | "privateB64">): { ok: boolean; message: string } {
  try {
    const probe = bytesToHex(crypto.getRandomValues(new Uint8Array(12)));
    const cipher = encryptRSA(probe, parsePublicKey(f.publicB64));
    const back = utf8Decode(decryptBytes(cipher, parsePrivateKey(f.privateB64)));
    return back === probe
      ? { ok: true, message: `OK: encrypted "${probe}" with the public key and got it back with the private key.` }
      : { ok: false, message: "The decrypted value does not match. The keys are not a pair." };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export function kotlinSnippet(publicB64: string): string {
  return `import java.security.KeyFactory
import java.security.PrivateKey
import java.security.PublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher

// Public key: X.509 (SubjectPublicKeyInfo), one-line Base64
const val PUBLIC_KEY = "${publicB64}"

fun publicKey(base64: String = PUBLIC_KEY): PublicKey =
    KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(base64)))

// Private key: PKCS#8, one-line Base64. Load it from a secret store, never from source code.
fun privateKey(base64: String): PrivateKey =
    KeyFactory.getInstance("RSA").generatePrivate(PKCS8EncodedKeySpec(Base64.getDecoder().decode(base64)))

fun String.encryptRSA(key: PublicKey): String {
    val cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding")
    cipher.init(Cipher.ENCRYPT_MODE, key)
    return Base64.getEncoder().encodeToString(cipher.doFinal(toByteArray(Charsets.UTF_8)))
}

fun String.decryptRSA(key: PrivateKey): String {
    val cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding")
    cipher.init(Cipher.DECRYPT_MODE, key)
    return String(cipher.doFinal(Base64.getDecoder().decode(this)), Charsets.UTF_8)
}`;
}
