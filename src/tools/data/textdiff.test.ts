import { describe, expect, it } from "vitest";
import { diffByLines, diffByTokens, inlineSegs, splitLines, unifiedPatch } from "./textdiff";
import { CHANGED_SAMPLE, ORIGINAL_SAMPLE } from "./TextCompare";

const O = { ignoreWhitespace: false, ignoreCase: false };

describe("splitLines", () => {
  it("handles CRLF and a final newline", () => {
    expect(splitLines("a\r\nb\n")).toEqual(["a", "b"]);
    expect(splitLines("")).toEqual([]);
    expect(splitLines("\n")).toEqual([""]);
  });
});

describe("diffByLines", () => {
  it("finds added, removed and unchanged lines", () => {
    const d = diffByLines("a\nb\nc\n", "a\nB\nc\nd\n", O)!;
    expect([d.added, d.removed, d.unchanged]).toEqual([2, 1, 2]);
    expect(d.blocks.map((b) => b.type)).toEqual(["same", "change", "same", "change"]);
  });

  it("numbers lines on both sides", () => {
    const d = diffByLines("x\na\n", "a\ny\n", O)!;
    const change = d.blocks[0];
    expect(change.type === "change" && change.dels[0]).toEqual({ no: 1, text: "x" });
    const same = d.blocks[1];
    expect(same.type === "same" && [same.left[0].no, same.right[0].no]).toEqual([2, 1]);
  });

  it("ignores whitespace and case when asked", () => {
    expect(diffByLines("a  b\nHello", "a b \nhello", { ignoreWhitespace: true, ignoreCase: true })!.added).toBe(0);
    expect(diffByLines("a  b", "a b", O)!.added).toBe(1);
  });

  it("treats CRLF and LF text as equal", () => {
    expect(diffByLines("a\r\nb\r\n", "a\nb", O)!.added).toBe(0);
  });

  it("highlights the changed words inside a changed line", () => {
    const d = diffByLines("  port: 8080\n", "  port: 8443\n", O)!;
    const b = d.blocks[0];
    if (b.type !== "change") throw new Error("expected a change");
    expect(b.dels[0].segs).toEqual([{ text: "  port: ", changed: false }, { text: "8080", changed: true }]);
    expect(b.adds[0].segs).toEqual([{ text: "  port: ", changed: false }, { text: "8443", changed: true }]);
  });

  it("pairs similar lines side by side, even when other lines were removed", () => {
    const d = diffByLines("a\ntimeout: 30\ncurrencies: [USD]\nz\n", "a\ncurrencies: [USD, KHR]\nz\n", O)!;
    const b = d.blocks[1];
    if (b.type !== "change") throw new Error("expected a change");
    expect(b.rows.map((r) => [r.del?.text ?? null, r.add?.text ?? null])).toEqual([["timeout: 30", null], ["currencies: [USD]", "currencies: [USD, KHR]"]]);
    expect(b.rows[1].add!.segs!.some((s) => s.changed && s.text.includes("KHR"))).toBe(true);
  });

  it("does not highlight words in lines that are completely different", () => {
    expect(inlineSegs("alpha beta gamma", "one two three", O)).toBeUndefined();
  });

  it("compares the samples", () => {
    const d = diffByLines(ORIGINAL_SAMPLE, CHANGED_SAMPLE, O)!;
    expect(d.added).toBeGreaterThan(3);
    expect(d.removed).toBeGreaterThan(3);
    expect(d.unchanged).toBeGreaterThan(8);
  });

  it("handles one empty side", () => {
    expect(diffByLines("", "a\nb", O)).toMatchObject({ added: 2, removed: 0, unchanged: 0 });
    expect(diffByLines("a\nb", "", O)).toMatchObject({ added: 0, removed: 2 });
  });
});

describe("diffByTokens", () => {
  it("counts changed words", () => {
    const d = diffByTokens("the quick brown fox", "the slow brown dog", "words", O)!;
    expect([d.added, d.removed, d.unchanged]).toEqual([2, 2, 2]);
  });
  it("diffs characters, ignoring case", () => {
    const d = diffByTokens("Payment", "payments", "chars", { ignoreWhitespace: false, ignoreCase: true })!;
    expect([d.added, d.removed]).toEqual([1, 0]);
  });
  it("ignores whitespace in character mode", () => {
    expect(diffByTokens("a  b ", "a b", "chars", { ignoreWhitespace: true, ignoreCase: false })!.added).toBe(0);
  });
});

describe("unifiedPatch", () => {
  it("writes a standard unified diff", () => {
    const p = unifiedPatch("a\nb\nc", "a\nB\nc");
    expect(p).toContain("--- original");
    expect(p).toContain("+++ changed");
    expect(p).toContain("@@ -1,3 +1,3 @@");
    expect(p).toContain("-b\n+B");
  });
});
