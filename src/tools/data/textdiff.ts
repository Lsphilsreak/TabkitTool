/** Text comparison built on the `diff` package. Pure functions, safe in Node tests. */
import { createTwoFilesPatch, diffArrays, diffChars, diffWords, diffWordsWithSpace, type Change } from "diff";

export interface DiffOptions {
  ignoreWhitespace: boolean;
  ignoreCase: boolean;
}

export interface Seg { text: string; changed: boolean }
export interface Line { no: number; text: string; segs?: Seg[] }

/** A run of equal lines, or a change: lines removed from the original and lines added in the new text. */
export type Block =
  | { type: "same"; left: Line[]; right: Line[] }
  | { type: "change"; dels: Line[]; adds: Line[]; rows: { del?: Line; add?: Line }[] };

export interface LineDiff {
  blocks: Block[];
  added: number;
  removed: number;
  unchanged: number;
}

export function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function normalizer(o: DiffOptions) {
  return (s: string) => {
    let t = s;
    if (o.ignoreWhitespace) t = t.replace(/\s+/g, " ").trim();
    if (o.ignoreCase) t = t.toLowerCase();
    return t;
  };
}

const MAX_INLINE = 2000;

/** Word-level highlights for a changed pair of lines, or undefined when the lines are too different. */
export function inlineSegs(a: string, b: string, o: DiffOptions): { left: Seg[]; right: Seg[] } | undefined {
  if (a.length > MAX_INLINE || b.length > MAX_INLINE) return undefined;
  const parts = diffWordsWithSpace(a, b, { ignoreCase: o.ignoreCase });
  let common = 0;
  const left: Seg[] = [];
  const right: Seg[] = [];
  // ignoreCase reports the new text for common parts; take the old text from `a` by length.
  let ai = 0;
  for (const p of parts) {
    if (p.added) right.push({ text: p.value, changed: true });
    else if (p.removed) { left.push({ text: a.slice(ai, ai + p.value.length), changed: true }); ai += p.value.length; }
    else {
      left.push({ text: a.slice(ai, ai + p.value.length), changed: false });
      right.push({ text: p.value, changed: false });
      ai += p.value.length;
      if (p.value.trim()) common += p.value.length;
    }
  }
  if (common < Math.max(a.trim().length, b.trim().length) * 0.25) return undefined;
  return { left: merge(left), right: merge(right) };
}

/** Joins whitespace that sits between two changed parts into the change, so highlights read as one block. */
function merge(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ws = !s.changed && !s.text.trim() && out.length && out[out.length - 1].changed && segs[i + 1]?.changed;
    const changed = s.changed || !!ws;
    const last = out[out.length - 1];
    if (last && last.changed === changed) last.text += s.text;
    else out.push({ text: s.text, changed });
  }
  return out;
}

/**
 * Puts removed and added lines side by side. Similar lines are paired (and get word highlights);
 * the rest fill the rows in order. Uses a small dynamic programme for blocks up to 60 × 60 lines.
 */
function alignRows(dels: Line[], adds: Line[], o: DiffOptions): { del?: Line; add?: Line }[] {
  const n = dels.length;
  const m = adds.length;
  const pairs: [number, number][] = [];
  if (n && m && n <= 60 && m <= 60) {
    const segs: (ReturnType<typeof inlineSegs> | undefined)[][] = [];
    const sim: number[][] = [];
    for (let i = 0; i < n; i++) {
      segs.push([]);
      sim.push([]);
      for (let j = 0; j < m; j++) {
        const r = inlineSegs(dels[i].text, adds[j].text, o);
        segs[i].push(r);
        sim[i].push(r ? similarity(r.left) : 0);
      }
    }
    // score[i][j] = best total similarity using dels[i..] and adds[j..]
    const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        score[i][j] = Math.max(score[i + 1][j], score[i][j + 1], sim[i][j] > 0 ? sim[i][j] + score[i + 1][j + 1] : 0);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (sim[i][j] > 0 && score[i][j] === sim[i][j] + score[i + 1][j + 1]) {
        const r = segs[i][j]!;
        dels[i].segs = r.left;
        adds[j].segs = r.right;
        pairs.push([i, j]);
        i++; j++;
      } else if (score[i][j] === score[i + 1][j]) i++;
      else j++;
    }
  } else if (n && m && n * m <= 40000) {
    for (let k = 0; k < Math.min(n, m); k++) {
      const r = inlineSegs(dels[k].text, adds[k].text, o);
      if (r) { dels[k].segs = r.left; adds[k].segs = r.right; }
    }
  }
  const rows: { del?: Line; add?: Line }[] = [];
  let i = 0;
  let j = 0;
  const zip = (iEnd: number, jEnd: number) => {
    while (i < iEnd || j < jEnd) rows.push({ del: i < iEnd ? dels[i++] : undefined, add: j < jEnd ? adds[j++] : undefined });
  };
  for (const [pi, pj] of pairs) { zip(pi, pj); rows.push({ del: dels[i++], add: adds[j++] }); }
  zip(n, m);
  return rows;
}

/** Share of the line that is unchanged (0..1), from the left-hand segments. */
function similarity(left: Seg[]): number {
  let same = 0;
  let all = 0;
  for (const s of left) { const k = s.text.trim().length; all += k; if (!s.changed) same += k; }
  return all ? Math.max(same / all, 0.01) : 0.01;
}

/** Line diff. Returns null when the texts are too different to compare within the time limit. */
export function diffByLines(a: string, b: string, o: DiffOptions, timeout = 3000): LineDiff | null {
  const A = splitLines(a);
  const B = splitLines(b);
  const norm = normalizer(o);
  const changes = diffArrays(A.map(norm), B.map(norm), { timeout });
  if (!changes) return null;
  const blocks: Block[] = [];
  let ai = 0;
  let bi = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (let k = 0; k < changes.length; k++) {
    const c = changes[k];
    if (!c.added && !c.removed) {
      const left: Line[] = [];
      const right: Line[] = [];
      for (let j = 0; j < c.count; j++) {
        left.push({ no: ai + 1, text: A[ai++] });
        right.push({ no: bi + 1, text: B[bi++] });
      }
      unchanged += c.count;
      blocks.push({ type: "same", left, right });
      continue;
    }
    let dels: Line[] = [];
    let adds: Line[] = [];
    if (c.removed) {
      dels = Array.from({ length: c.count }, () => ({ no: ai + 1, text: A[ai++] }));
      const next = changes[k + 1];
      if (next?.added) { k++; adds = Array.from({ length: next.count }, () => ({ no: bi + 1, text: B[bi++] })); }
    } else {
      adds = Array.from({ length: c.count }, () => ({ no: bi + 1, text: B[bi++] }));
    }
    removed += dels.length;
    added += adds.length;
    blocks.push({ type: "change", dels, adds, rows: alignRows(dels, adds, o) });
  }
  return { blocks, added, removed, unchanged };
}

export type Granularity = "words" | "chars";

export interface TokenDiff {
  parts: Change[];
  added: number;
  removed: number;
  unchanged: number;
}

const countWords = (s: string) => (s.match(/\S+/g) ?? []).length;

/** Word or character diff. Returns null when it would take too long. */
export function diffByTokens(a: string, b: string, by: Granularity, o: DiffOptions, timeout = 2000): TokenDiff | null {
  let x = a.replace(/\r\n?/g, "\n");
  let y = b.replace(/\r\n?/g, "\n");
  let parts: Change[] | undefined;
  if (by === "words") {
    parts = o.ignoreWhitespace ? diffWords(x, y, { ignoreCase: o.ignoreCase, timeout }) : diffWordsWithSpace(x, y, { ignoreCase: o.ignoreCase, timeout });
  } else {
    if (o.ignoreWhitespace) {
      const squash = (s: string) => s.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n");
      x = squash(x);
      y = squash(y);
    }
    parts = diffChars(x, y, { ignoreCase: o.ignoreCase, timeout });
  }
  if (!parts) return null;
  const size = by === "words" ? countWords : (s: string) => s.replace(/\s/g, "").length;
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const p of parts) {
    if (p.added) added += size(p.value);
    else if (p.removed) removed += size(p.value);
    else unchanged += size(p.value);
  }
  return { parts, added, removed, unchanged };
}

/** Standard unified diff (patch) text, for copying into a review or `git apply`. */
export function unifiedPatch(a: string, b: string, names = ["original", "changed"]): string {
  const norm = (s: string) => (s && !s.endsWith("\n") ? s + "\n" : s).replace(/\r\n?/g, "\n");
  return createTwoFilesPatch(names[0], names[1], norm(a), norm(b), undefined, undefined, { context: 3 })
    .replace(/^=+\n/m, "")
    .replace(/^Index: .*\n/m, "");
}
