import type { CatId } from "./types";

/** Class strings are written out in full so Tailwind finds them. */
export interface Cat {
  id: CatId;
  name: string;
  blurb: string;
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
  { id: "data", name: "Data & text", blurb: "Format, convert, query and compare.", tile: "from-sky-500 to-blue-600 shadow-blue-500/30", text: "text-blue-600 dark:text-blue-400", soft: "bg-blue-50 text-blue-700 ring-blue-600/15 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20", dot: "bg-blue-500" },
  { id: "encoding", name: "Encoding", blurb: "Base64, URL, hex, images and files.", tile: "from-violet-500 to-purple-600 shadow-purple-500/30", text: "text-violet-600 dark:text-violet-400", soft: "bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/20", dot: "bg-violet-500" },
  { id: "security", name: "Security", blurb: "RSA, JWT, hashes, keys and certificates.", tile: "from-amber-500 to-orange-600 shadow-orange-500/30", text: "text-orange-600 dark:text-orange-400", soft: "bg-orange-50 text-orange-700 ring-orange-600/15 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-400/20", dot: "bg-orange-500" },
  { id: "khqr", name: "KHQR", blurb: "Decode and build Bakong KHQR payment strings.", tile: "from-rose-500 to-red-600 shadow-red-500/30", text: "text-rose-600 dark:text-rose-400", soft: "bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/20", dot: "bg-rose-500" },
  { id: "time", name: "Time & IDs", blurb: "Unix timestamps and UUIDs.", tile: "from-emerald-500 to-teal-600 shadow-teal-500/30", text: "text-teal-600 dark:text-teal-400", soft: "bg-teal-50 text-teal-700 ring-teal-600/15 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-400/20", dot: "bg-teal-500" },
];

export const catById = Object.fromEntries(CATS.map((c) => [c.id, c])) as Record<CatId, Cat>;
