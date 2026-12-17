import { Binary, Braces, Clock3, Palette, QrCode, ShieldCheck, type LucideIcon } from "lucide-react";
import type { CatId } from "./types";

/** Class strings are written out in full so Tailwind finds them. */
export interface Cat {
  id: CatId;
  name: string;
  blurb: string;
  /** Longer description for the category's section on the home page. */
  about: string;
  /** Three short highlights shown as a checklist. */
  points: string[];
  icon: LucideIcon;
  /** Glow colour (any CSS colour) for the section background. */
  glow: string;
  /** gradient for icon tiles */
  tile: string;
  /** text colour for small accents */
  text: string;
  /** soft background for chips */
  soft: string;
  /** solid dot */
  dot: string;
}

export const CATS: Cat[] = [
  {
    id: "data", name: "Data & text", blurb: "Format, convert, query and compare.",
    about: "Clean up messy API payloads and move data between formats. Pretty-print or minify JSON and XML with clear error positions, convert JSON to YAML, XML or CSV and back, pull values out with JSONPath, generate TypeScript or Kotlin types from a sample, and diff two texts line by line.",
    points: ["Errors shown with line and column", "JSON ⇄ YAML ⇄ XML ⇄ CSV", "TypeScript and Kotlin types from JSON"],
    icon: Braces, glow: "var(--color-blue-500)",
    tile: "from-sky-500 to-blue-600 shadow-blue-500/30", text: "text-blue-600 dark:text-blue-400", soft: "bg-blue-50 text-blue-700 ring-blue-600/15 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20", dot: "bg-blue-500",
  },
  {
    id: "encoding", name: "Encoding", blurb: "Base64, URL, hex, images and files.",
    about: "Encode and decode the formats you meet in every request and log. Encode text to Base64 and decode it back in UTF-8, UTF-16 or Latin-1, preview Base64 images, turn whole files into data URIs, percent-encode URLs and split them into parts, and view raw bytes as hex, binary or code literals.",
    points: ["Base64 encode & decode in one place", "Image and file previews", "Hex, binary and number bases"],
    icon: Binary, glow: "var(--color-violet-500)",
    tile: "from-violet-500 to-purple-600 shadow-purple-500/30", text: "text-violet-600 dark:text-violet-400", soft: "bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/20", dot: "bg-violet-500",
  },
  {
    id: "security", name: "Security", blurb: "RSA, JWT, hashes, keys and certificates.",
    about: "Work with keys and tokens without sending them to a server. Encrypt and decrypt with RSA/ECB/PKCS1Padding, generate key pairs, read and verify JWTs, hash text or files, and inspect certificates, chains and CSRs.",
    points: ["Matches Java and Kotlin RSA output", "JWT signature check", "Certificate dates, SANs and fingerprints"],
    icon: ShieldCheck, glow: "var(--color-orange-500)",
    tile: "from-amber-500 to-orange-600 shadow-orange-500/30", text: "text-orange-600 dark:text-orange-400", soft: "bg-orange-50 text-orange-700 ring-orange-600/15 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-400/20", dot: "bg-orange-500",
  },
  {
    id: "khqr", name: "KHQR", blurb: "Decode and build Bakong KHQR payment strings.",
    about: "Read and create Bakong KHQR payment codes. Decode a KHQR string or QR image into every field, amount, expiry and CRC, or build a test code, QR image and payment card for any Bakong account.",
    points: ["Decode from text or a QR image", "CRC check on every code", "Ready-to-scan test cards"],
    icon: QrCode, glow: "var(--color-rose-500)",
    tile: "from-rose-500 to-red-600 shadow-red-500/30", text: "text-rose-600 dark:text-rose-400", soft: "bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/20", dot: "bg-rose-500",
  },
  {
    id: "time", name: "Time & IDs", blurb: "Timestamps, cron schedules and UUIDs.",
    about: "Turn epoch numbers into readable dates, schedules into plain English, and create unique IDs. Convert seconds, milliseconds, microseconds or nanoseconds to UTC, local and Phnom Penh time, explain cron expressions with their next run times, and generate or inspect v4 and v7 UUIDs in bulk.",
    points: ["s, ms, µs and ns detected automatically", "Cron in plain English, with next runs", "Bulk v4 and v7 UUIDs"],
    icon: Clock3, glow: "var(--color-teal-500)",
    tile: "from-emerald-500 to-teal-600 shadow-teal-500/30", text: "text-teal-600 dark:text-teal-400", soft: "bg-teal-50 text-teal-700 ring-teal-600/15 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-400/20", dot: "bg-teal-500",
  },
  {
    id: "web", name: "Web & design", blurb: "Colours and QR codes.",
    about: "Pick, convert and check colours, and make QR codes for anything. Move a colour between HEX, RGB, HSL, OKLCH, Android and Swift, check text contrast against WCAG, build a full shade scale, and create QR codes for links, Wi-Fi, contacts or messages with your own colours.",
    points: ["HEX, RGB, HSL, OKLCH, Android, Swift", "WCAG contrast check and shade scales", "QR codes as PNG or SVG"],
    icon: Palette, glow: "var(--color-fuchsia-500)",
    tile: "from-fuchsia-500 to-pink-600 shadow-pink-500/30", text: "text-fuchsia-600 dark:text-fuchsia-400", soft: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-600/15 dark:bg-fuchsia-500/10 dark:text-fuchsia-300 dark:ring-fuchsia-400/20", dot: "bg-fuchsia-500",
  },
];

export const catById = Object.fromEntries(CATS.map((c) => [c.id, c])) as Record<CatId, Cat>;
