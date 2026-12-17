import type { Detection, ToolDef } from "./types";
import { tools as data } from "../tools/data";
import { tools as encoding } from "../tools/encoding";
import { tools as security } from "../tools/security";
import { tools as khqr } from "../tools/khqr";
import { tools as time } from "../tools/time";
import { tools as web } from "../tools/web";
import { catById } from "./cats";

export const TOOLS: ToolDef[] = [...data, ...encoding, ...security, ...khqr, ...time, ...web];
export const toolById: Record<string, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

export interface Match extends Detection { tool: ToolDef }

/** Runs every tool's detect() on pasted text, best first. */
export function detect(text: string): Match[] {
  if (!text || !text.trim()) return [];
  const out: Match[] = [];
  for (const tool of TOOLS) {
    if (!tool.detect) continue;
    try {
      const r = tool.detect(text);
      if (r && r.score > 0) out.push({ ...r, tool });
    } catch { /* a detector must never break the page */ }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Search score for the palette and home filter. 0 = no match. */
export function searchScore(t: ToolDef, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const name = t.name.toLowerCase();
  const hay = `${t.name} ${t.desc} ${t.keywords} ${catById[t.cat].name} ${t.id}`.toLowerCase();
  if (name.startsWith(q)) return 4;
  if (name.includes(q)) return 3;
  if (q.split(/\s+/).every((w) => hay.includes(w))) return 2;
  return 0;
}

export function search(query: string): ToolDef[] {
  return TOOLS.map((t) => ({ t, s: searchScore(t, query) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.t);
}
