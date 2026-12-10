/** File type detection from magic bytes, and image dimensions from headers. Pure, safe in Node tests. */

export type Kind = "image" | "document" | "archive" | "audio" | "video" | "font" | "text" | "binary";

export interface FileType {
  /** Short name, e.g. "PNG image". */
  label: string;
  mime: string;
  /** File extension without the dot. */
  ext: string;
  kind: Kind;
}

const T = (label: string, mime: string, ext: string, kind: Kind): FileType => ({ label, mime, ext, kind });

export const UNKNOWN: FileType = T("Unknown binary data", "application/octet-stream", "bin", "binary");

const startsWith = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((x, i) => b[at + i] === x);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));
const hasAscii = (b: Uint8Array, s: string, at = 0) => b.length >= at + s.length && ascii(b, at, at + s.length) === s;

/** Searches the first `limit` bytes for an ASCII string. */
function findAscii(b: Uint8Array, s: string, limit = 4096): boolean {
  const end = Math.min(b.length, limit) - s.length;
  outer: for (let i = 0; i <= end; i++) {
    for (let j = 0; j < s.length; j++) if (b[i + j] !== s.charCodeAt(j)) continue outer;
    return true;
  }
  return false;
}

function sniffZip(b: Uint8Array): FileType {
  // Office Open XML, ODF, JAR, APK and EPUB are ZIP files; the first entries give them away.
  if (findAscii(b, "mimetypeapplication/epub+zip", 200)) return T("EPUB e-book", "application/epub+zip", "epub", "document");
  if (findAscii(b, "mimetypeapplication/vnd.oasis.opendocument.text", 200)) return T("OpenDocument text", "application/vnd.oasis.opendocument.text", "odt", "document");
  if (findAscii(b, "mimetypeapplication/vnd.oasis.opendocument.spreadsheet", 200)) return T("OpenDocument spreadsheet", "application/vnd.oasis.opendocument.spreadsheet", "ods", "document");
  const scan = 64 * 1024;
  if (findAscii(b, "word/", scan)) return T("Word document (DOCX)", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx", "document");
  if (findAscii(b, "xl/", scan)) return T("Excel workbook (XLSX)", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx", "document");
  if (findAscii(b, "ppt/", scan)) return T("PowerPoint (PPTX)", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx", "document");
  if (findAscii(b, "AndroidManifest.xml", scan)) return T("Android app (APK)", "application/vnd.android.package-archive", "apk", "archive");
  if (findAscii(b, "META-INF/MANIFEST.MF", scan)) return T("Java archive (JAR)", "application/java-archive", "jar", "archive");
  return T("ZIP archive", "application/zip", "zip", "archive");
}

function sniffFtyp(b: Uint8Array): FileType | null {
  if (!hasAscii(b, "ftyp", 4)) return null;
  const brand = ascii(b, 8, 12);
  if (brand === "avif" || brand === "avis") return T("AVIF image", "image/avif", "avif", "image");
  if (/^hei[cx]|^mif1|^heim|^heis/.test(brand)) return T("HEIC image", "image/heic", "heic", "image");
  if (brand.startsWith("qt")) return T("QuickTime video", "video/quicktime", "mov", "video");
  if (brand === "M4A ") return T("M4A audio", "audio/mp4", "m4a", "audio");
  return T("MP4 video", "video/mp4", "mp4", "video");
}

/** Sniffs the text types: SVG, JSON, XML, HTML, PEM, plain text. Null when the bytes are not text. */
function sniffText(b: Uint8Array): FileType | null {
  const head = b.subarray(0, 4096);
  let text: string;
  try {
    // A cut multi-byte character at the end of the window is fine.
    text = new TextDecoder("utf-8", { fatal: true }).decode(head.length < b.length ? trimPartialUtf8(head) : head);
  } catch { return null; }
  let ctrl = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) ctrl++;
  }
  if (ctrl > text.length * 0.02 + 1) return null;
  const t = text.replace(/^﻿/, "").trimStart();
  const lower = t.slice(0, 1024).toLowerCase();
  if (lower.startsWith("<svg") || (lower.startsWith("<?xml") || lower.startsWith("<!--") || lower.startsWith("<!doctype svg")) && /<svg[\s>]/.test(lower))
    return T("SVG image", "image/svg+xml", "svg", "image");
  if (lower.startsWith("<!doctype html") || lower.startsWith("<html")) return T("HTML document", "text/html", "html", "text");
  if (lower.startsWith("<?xml")) return T("XML document", "application/xml", "xml", "text");
  if (/^-----BEGIN [A-Z0-9 ]+-----/.test(t)) return T("PEM text (key or certificate)", "application/x-pem-file", "pem", "text");
  if (/^[{[]/.test(t)) {
    if (head.length === b.length) {
      try { JSON.parse(text); return T("JSON", "application/json", "json", "text"); } catch { /* not JSON */ }
    } else if (/^[{[]\s*["{[\]}]/.test(t)) return T("JSON", "application/json", "json", "text");
  }
  if (/^%PDF-/.test(t)) return null;
  return T("Plain text", "text/plain", "txt", "text");
}

/** Drops an incomplete UTF-8 sequence at the end of a window. */
function trimPartialUtf8(b: Uint8Array): Uint8Array {
  let i = b.length - 1;
  let n = 0;
  while (i >= 0 && n < 4 && (b[i] & 0xc0) === 0x80) { i--; n++; }
  if (i < 0) return b;
  const lead = b[i];
  const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
  return need > n + 1 ? b.subarray(0, i) : b;
}

/** Detects the file type of some bytes (only the first few KB are read, except for ZIP flavours). */
export function sniff(b: Uint8Array): FileType {
  if (!b.length) return T("Empty", "application/octet-stream", "bin", "binary");
  // images
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return T("PNG image", "image/png", "png", "image");
  if (startsWith(b, [0xff, 0xd8, 0xff])) return T("JPEG image", "image/jpeg", "jpg", "image");
  if (hasAscii(b, "GIF87a") || hasAscii(b, "GIF89a")) return T("GIF image", "image/gif", "gif", "image");
  if (hasAscii(b, "RIFF") && hasAscii(b, "WEBP", 8)) return T("WebP image", "image/webp", "webp", "image");
  if (hasAscii(b, "BM") && b.length >= 26 && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) return T("BMP image", "image/bmp", "bmp", "image");
  if (startsWith(b, [0, 0, 1, 0]) && b.length >= 6 && (b[4] | b[5]) !== 0) return T("ICO icon", "image/x-icon", "ico", "image");
  if (startsWith(b, [0, 0, 2, 0]) && b.length >= 6 && (b[4] | b[5]) !== 0) return T("CUR cursor", "image/x-icon", "cur", "image");
  if (startsWith(b, [0x49, 0x49, 0x2a, 0]) || startsWith(b, [0x4d, 0x4d, 0, 0x2a])) return T("TIFF image", "image/tiff", "tiff", "image");
  const ftyp = sniffFtyp(b);
  if (ftyp) return ftyp;
  // documents and archives
  if (hasAscii(b, "%PDF-")) return T("PDF document", "application/pdf", "pdf", "document");
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06])) return sniffZip(b);
  if (startsWith(b, [0x1f, 0x8b])) return T("GZIP archive", "application/gzip", "gz", "archive");
  if (startsWith(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return T("7-Zip archive", "application/x-7z-compressed", "7z", "archive");
  if (hasAscii(b, "Rar!\x1a\x07")) return T("RAR archive", "application/vnd.rar", "rar", "archive");
  if (hasAscii(b, "BZh") && b.length > 3 && b[3] >= 0x31 && b[3] <= 0x39) return T("BZIP2 archive", "application/x-bzip2", "bz2", "archive");
  if (startsWith(b, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return T("XZ archive", "application/x-xz", "xz", "archive");
  if (hasAscii(b, "ustar", 257)) return T("TAR archive", "application/x-tar", "tar", "archive");
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return T("Old Office document (DOC/XLS)", "application/x-ole-storage", "doc", "document");
  if (hasAscii(b, "{\\rtf")) return T("RTF document", "application/rtf", "rtf", "document");
  // media
  if (hasAscii(b, "ID3") || (b[0] === 0xff && (b[1] === 0xfb || b[1] === 0xf3 || b[1] === 0xf2))) return T("MP3 audio", "audio/mpeg", "mp3", "audio");
  if (hasAscii(b, "RIFF") && hasAscii(b, "WAVE", 8)) return T("WAV audio", "audio/wav", "wav", "audio");
  if (hasAscii(b, "OggS")) return T("Ogg media", "audio/ogg", "ogg", "audio");
  if (hasAscii(b, "fLaC")) return T("FLAC audio", "audio/flac", "flac", "audio");
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return T("WebM / MKV video", "video/webm", "webm", "video");
  // fonts
  if (hasAscii(b, "wOFF")) return T("WOFF font", "font/woff", "woff", "font");
  if (hasAscii(b, "wOF2")) return T("WOFF2 font", "font/woff2", "woff2", "font");
  if (hasAscii(b, "OTTO")) return T("OpenType font", "font/otf", "otf", "font");
  if (startsWith(b, [0, 1, 0, 0, 0])) return T("TrueType font", "font/ttf", "ttf", "font");
  // executables and data
  if (startsWith(b, [0, 0x61, 0x73, 0x6d])) return T("WebAssembly module", "application/wasm", "wasm", "binary");
  if (startsWith(b, [0x7f, 0x45, 0x4c, 0x46])) return T("ELF executable", "application/x-elf", "elf", "binary");
  if (hasAscii(b, "MZ") && b.length >= 64) return T("Windows executable", "application/vnd.microsoft.portable-executable", "exe", "binary");
  if (startsWith(b, [0xca, 0xfe, 0xba, 0xbe])) return T("Java class file", "application/java-vm", "class", "binary");
  if (hasAscii(b, "SQLite format 3\0")) return T("SQLite database", "application/vnd.sqlite3", "sqlite", "binary");
  if (isDer(b)) return T("DER (ASN.1): key or certificate", "application/x-x509-ca-cert", "der", "binary");
  return sniffText(b) || UNKNOWN;
}

/** A DER SEQUENCE whose length covers the whole buffer (30 82 LL LL / 30 81 LL). */
function isDer(b: Uint8Array): boolean {
  if (b[0] !== 0x30 || b.length < 4) return false;
  if (b[1] === 0x82) return ((b[2] << 8) | b[3]) + 4 === b.length;
  if (b[1] === 0x81) return b[2] + 3 === b.length;
  if (b[1] === 0x83 && b.length >= 5) return ((b[2] << 16) | (b[3] << 8) | b[4]) + 5 === b.length;
  return false;
}

/** File types a browser <img> can show. */
export const BROWSER_IMAGES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/x-icon", "image/svg+xml", "image/avif"]);

/** Reads width and height from the image header. Null when unknown or not an image. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
  const i32le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
  const t = sniff(b);
  try {
    switch (t.mime) {
      case "image/png":
        if (b.length >= 24 && hasAscii(b, "IHDR", 12)) return { width: u32be(16), height: u32be(20) };
        return null;
      case "image/gif":
        return b.length >= 10 ? { width: u16le(6), height: u16le(8) } : null;
      case "image/bmp": {
        if (b.length < 26) return null;
        const hdr = b[14] | (b[15] << 8);
        if (hdr === 12) return { width: u16le(18), height: u16le(20) };
        return { width: Math.abs(i32le(18)), height: Math.abs(i32le(22)) };
      }
      case "image/x-icon": {
        if (b.length < 8) return null;
        return { width: b[6] || 256, height: b[7] || 256 };
      }
      case "image/webp": {
        const chunk = ascii(b, 12, 16);
        if (chunk === "VP8 " && b.length >= 30) return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
        if (chunk === "VP8L" && b.length >= 25) {
          const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
          return { width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 };
        }
        if (chunk === "VP8X" && b.length >= 30) {
          return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
        }
        return null;
      }
      case "image/jpeg": {
        let i = 2;
        while (i + 9 < b.length) {
          if (b[i] !== 0xff) { i++; continue; }
          const m = b[i + 1];
          if (m === 0xff) { i++; continue; }
          if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
          // SOFn markers carry the frame size (not DHT C4, JPG C8, DAC CC)
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: u16be(i + 5), width: u16be(i + 7) };
          i += 2 + u16be(i + 2);
        }
        return null;
      }
      case "image/svg+xml": {
        const head = new TextDecoder().decode(b.subarray(0, 4096));
        const tag = /<svg\b[^>]*>/i.exec(head)?.[0];
        if (!tag) return null;
        const num = (name: string) => { const m = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, "i").exec(tag); return m ? parseFloat(m[1]) : null; };
        const w = num("width"), h = num("height");
        if (w && h) return { width: w, height: h };
        const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
        return vb ? { width: parseFloat(vb[1]), height: parseFloat(vb[2]) } : null;
      }
    }
  } catch { /* truncated header */ }
  return null;
}

/** Splits a data: URI. Payload bytes are decoded (Base64 or percent-encoded). Null when not a data URI. */
export function parseDataUri(s: string): { mime: string; base64: boolean; payload: string } | null {
  const m = /^data:([^,]*?),/i.exec(s.trimStart());
  if (!m) return null;
  const meta = m[1].split(";").map((x) => x.trim());
  const base64 = meta.some((x) => x.toLowerCase() === "base64");
  const mime = (meta[0] && meta[0].includes("/") ? meta[0] : "text/plain").toLowerCase();
  return { mime, base64, payload: s.trimStart().slice(m[0].length).trim() };
}
