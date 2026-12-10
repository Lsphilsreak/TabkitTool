/*
 * RSA encryption, compatible with Java/Kotlin:
 *   Cipher.getInstance("RSA/ECB/PKCS1Padding") + X509EncodedKeySpec + Base64
 *
 * No dependencies. Runs in the browser and in Node.js (for tests).
 * Everything happens locally: no key or text ever leaves the machine.
 */
(function (root) {
  "use strict";

  // OID 1.2.840.113549.1.1.1 (rsaEncryption)
  var RSA_OID = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01];

  /* ---------- Base64 ---------- */

  function cleanKeyText(text) {
    if (!text) return { b64: "", pemType: null };
    var pemType = null;
    var m = /-----BEGIN ([A-Z0-9 ]+)-----/.exec(text);
    if (m) pemType = m[1];
    var b64 = text
      .replace(/-----(BEGIN|END) [A-Z0-9 ]+-----/g, "")
      .replace(/\\n|\\r/g, "") // literal "\n" copied from JSON / code strings
      .replace(/["'\s]/g, "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    return { b64: b64, pemType: pemType };
  }

  function base64ToBytes(b64) {
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) {
      throw new Error("The public key is not valid Base64.");
    }
    while (b64.length % 4 !== 0) b64 += "=";
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToBase64(bytes) {
    var bin = "";
    var CHUNK = 0x8000;
    for (var i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }

  /* ---------- Minimal DER reader ---------- */

  function readTLV(buf, pos) {
    if (pos + 2 > buf.length) throw new Error("Key data ends too early.");
    var tag = buf[pos++];
    var len = buf[pos++];
    if (len & 0x80) {
      var n = len & 0x7f;
      if (n === 0 || n > 4) throw new Error("Unsupported DER length.");
      len = 0;
      for (var i = 0; i < n; i++) len = (len * 256) + buf[pos++];
    }
    var end = pos + len;
    if (end > buf.length) throw new Error("Key data ends too early.");
    return { tag: tag, start: pos, end: end };
  }

  function children(buf, tlv) {
    var list = [];
    var pos = tlv.start;
    while (pos < tlv.end) {
      var c = readTLV(buf, pos);
      list.push(c);
      pos = c.end;
    }
    return list;
  }

  function bytesToBigInt(bytes) {
    var hex = "";
    for (var i = 0; i < bytes.length; i++) {
      hex += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    }
    return hex ? BigInt("0x" + hex) : 0n;
  }

  function bigIntToBytes(value, length) {
    var hex = value.toString(16);
    if (hex.length % 2) hex = "0" + hex;
    var raw = new Uint8Array(hex.length / 2);
    for (var i = 0; i < raw.length; i++) raw[i] = parseInt(hex.substr(i * 2, 2), 16);
    if (raw.length > length) throw new Error("Internal error: value too large.");
    var out = new Uint8Array(length);
    out.set(raw, length - raw.length);
    return out;
  }

  // RSAPublicKey ::= SEQUENCE { modulus INTEGER, publicExponent INTEGER }
  function parsePkcs1(buf, seq) {
    var parts = children(buf, seq);
    if (parts.length < 2 || parts[0].tag !== 0x02 || parts[1].tag !== 0x02) {
      throw new Error("Not an RSA public key.");
    }
    return {
      n: bytesToBigInt(buf.subarray(parts[0].start, parts[0].end)),
      e: bytesToBigInt(buf.subarray(parts[1].start, parts[1].end)),
    };
  }

  /**
   * Parses a public key the same way Java's X509EncodedKeySpec does
   * (SubjectPublicKeyInfo / "BEGIN PUBLIC KEY"). A PKCS#1
   * "BEGIN RSA PUBLIC KEY" is also accepted, flagged as such.
   */
  function parsePublicKey(text) {
    var cleaned = cleanKeyText(text);
    if (!cleaned.b64) throw new Error("Paste a public key first.");
    if (cleaned.pemType && /PRIVATE/.test(cleaned.pemType)) {
      throw new Error("This is a PRIVATE key. Paste the PUBLIC key only.");
    }
    var der = base64ToBytes(cleaned.b64);
    var top = readTLV(der, 0);
    if (top.tag !== 0x30) throw new Error("Not a valid public key (expected a DER SEQUENCE).");

    var parts = children(der, top);
    var format, key;

    if (parts.length >= 2 && parts[0].tag === 0x02 && parts[1].tag === 0x02) {
      format = "PKCS#1 (RSA PUBLIC KEY)";
      key = parsePkcs1(der, top);
    } else if (parts.length >= 2 && parts[0].tag === 0x30 && parts[1].tag === 0x03) {
      var alg = children(der, parts[0]);
      if (!alg.length || alg[0].tag !== 0x06) throw new Error("Missing algorithm identifier.");
      var oid = der.subarray(alg[0].start, alg[0].end);
      var isRsa = oid.length === RSA_OID.length && RSA_OID.every(function (b, i) { return oid[i] === b; });
      if (!isRsa) throw new Error("This public key is not an RSA key (e.g. EC). RSA is required.");
      var bitStr = parts[1];
      if (der[bitStr.start] !== 0) throw new Error("Unexpected BIT STRING padding.");
      var inner = readTLV(der, bitStr.start + 1);
      format = "X.509 SubjectPublicKeyInfo";
      key = parsePkcs1(der, inner);
    } else {
      throw new Error("Unrecognised key format. Expected an X.509 (SubjectPublicKeyInfo) RSA public key.");
    }

    var bits = key.n.toString(2).length;
    var k = Math.ceil(bits / 8);
    return {
      n: key.n,
      e: key.e,
      bits: bits,
      byteLength: k,
      maxInputBytes: k - 11,
      format: format,
      javaCompatible: format.indexOf("X.509") === 0,
    };
  }

  /* ---------- RSA PKCS#1 v1.5 encryption ---------- */

  function modPow(base, exp, mod) {
    var result = 1n;
    base %= mod;
    while (exp > 0n) {
      if (exp & 1n) result = (result * base) % mod;
      exp >>= 1n;
      base = (base * base) % mod;
    }
    return result;
  }

  function randomNonZero(len) {
    var out = new Uint8Array(len);
    var filled = 0;
    var buf = new Uint8Array(len + 16);
    while (filled < len) {
      root.crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length && filled < len; i++) {
        if (buf[i] !== 0) out[filled++] = buf[i];
      }
    }
    return out;
  }

  function utf8(text) {
    return new TextEncoder().encode(text);
  }

  /** Encrypts already-encoded bytes. Returns Base64 ciphertext. */
  function encryptBytes(message, key) {
    var k = key.byteLength;
    if (message.length > k - 11) {
      throw new Error("Input is " + message.length + " bytes; this " + key.bits +
        "-bit key can encrypt at most " + (k - 11) + " bytes.");
    }
    // EM = 0x00 || 0x02 || PS (non-zero random, >= 8 bytes) || 0x00 || M
    var em = new Uint8Array(k);
    em[0] = 0x00;
    em[1] = 0x02;
    em.set(randomNonZero(k - 3 - message.length), 2);
    em[k - message.length - 1] = 0x00;
    em.set(message, k - message.length);

    var c = modPow(bytesToBigInt(em), key.e, key.n);
    return bytesToBase64(bigIntToBytes(c, k));
  }

  /** Same as Kotlin's String.encryptRSA(publicKey). */
  function encryptRSA(text, publicKeyOrParsed) {
    var key = typeof publicKeyOrParsed === "string" ? parsePublicKey(publicKeyOrParsed) : publicKeyOrParsed;
    return encryptBytes(utf8(text), key);
  }

  var api = {
    parsePublicKey: parsePublicKey,
    encryptRSA: encryptRSA,
    encryptBytes: encryptBytes,
    utf8: utf8,
    byteLength: function (text) { return utf8(text).length; },
  };

  root.RsaTool = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
