/** Small text helpers shared by the data tools. Pure functions, safe in Node tests. */

export const stripBom = (s: string): string => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

/** 1-based line and column of a 0-based offset. */
export function lineCol(text: string, offset: number): { line: number; col: number } {
  let line = 1;
  let start = 0;
  const end = Math.min(Math.max(offset, 0), text.length);
  for (let i = text.indexOf("\n"); i !== -1 && i < end; i = text.indexOf("\n", i + 1)) {
    line++;
    start = i + 1;
  }
  return { line, col: end - start + 1 };
}

/** 0-based offset of a 1-based line and column. */
export function offsetOf(text: string, line: number, col: number): number {
  let start = 0;
  for (let l = 1; l < line; l++) {
    const i = text.indexOf("\n", start);
    if (i === -1) return text.length;
    start = i + 1;
  }
  return Math.min(start + Math.max(col - 1, 0), text.length);
}

/** The text of one 1-based line, without its line break. */
export function lineAt(text: string, line: number): string {
  let start = 0;
  for (let l = 1; l < line; l++) {
    const i = text.indexOf("\n", start);
    if (i === -1) return "";
    start = i + 1;
  }
  const end = text.indexOf("\n", start);
  return text.slice(start, end === -1 ? text.length : end).replace(/\r$/, "");
}

export function countLines(text: string): number {
  if (!text) return 0;
  let n = 1;
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

export const byteSize = (s: string): number => new TextEncoder().encode(s).length;

/** Describe a character for an error message: "','", "end of input", "a line break". */
export function describeChar(ch: string | undefined): string {
  if (ch === undefined || ch === "") return "the end of the input";
  if (ch === "\n" || ch === "\r") return "a line break";
  if (ch === "\t") return "a tab";
  if (ch === " ") return "a space";
  const c = ch.charCodeAt(0);
  if (c < 0x20) return `control character U+${c.toString(16).padStart(4, "0").toUpperCase()}`;
  if (c === 0xfeff) return "a byte order mark";
  if (c === 0xa0) return "a non-breaking space";
  if (c >= 0x2018 && c <= 0x201f) return `a curly quote ${ch}`;
  return `'${ch}'`;
}

/** An error with a 1-based position, used by every parser in this folder. */
export interface PosError {
  message: string;
  line: number;
  col: number;
}

export const posMessage = (e: PosError): string => `Line ${e.line}, column ${e.col}: ${e.message}`;
