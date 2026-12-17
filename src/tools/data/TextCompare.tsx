/** Text compare: line, word or character diff with side-by-side and unified views. */
import { Fragment, useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { ArrowLeftRight, ChevronsUpDown, GitCompare } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Button, Checkbox, CodeArea, Cols, CopyButton, cx, DownloadButton, Field, Figs, LinkButton, Note, Pane, Row, Segmented, Stack, Status } from "../../components/ui";
import { plural } from "../../lib/bytes";
import { OpenFileButton } from "./shared";
import { diffByLines, diffByTokens, unifiedPatch, type Block, type DiffOptions, type Line, type LineDiff, type Seg, type TokenDiff } from "./textdiff";

export const ORIGINAL_SAMPLE = `server:
  port: 8080
spring:
  datasource:
    url: jdbc:postgresql://db-uat:5432/payments
    username: payment_app
    hikari:
      maximum-pool-size: 10
khqr:
  merchant-name: Coffee Corner
  merchant-city: Phnom Penh
  timeout-seconds: 30
  currencies: [USD]
logging:
  level:
    root: INFO
    com.example.payment: DEBUG
`;

export const CHANGED_SAMPLE = `server:
  port: 8443
  ssl:
    enabled: true
spring:
  datasource:
    url: jdbc:postgresql://db-prod:5432/payments
    username: payment_app
    hikari:
      maximum-pool-size: 20
khqr:
  merchant-name: Coffee Corner
  merchant-city: Phnom Penh
  currencies: [USD, KHR]
logging:
  level:
    root: WARN
    com.example.payment: DEBUG
`;

type By = "lines" | "words" | "chars";
type View = "split" | "unified";
const CONTEXT = 3;

/* ---------- colours (translucent so they work in light and dark mode) ---------- */
const DEL_ROW = "bg-red-500/10 text-red-700 dark:text-red-300";
const ADD_ROW = "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
const DEL_MARK = "rounded-[3px] bg-red-500/25 text-red-800 dark:bg-red-400/30 dark:text-red-100";
const ADD_MARK = "rounded-[3px] bg-emerald-500/25 text-emerald-800 dark:bg-emerald-400/25 dark:text-emerald-100";
const DEL_GUTTER = "bg-red-500/15 text-red-700/70 dark:text-red-300/70";
const ADD_GUTTER = "bg-emerald-500/15 text-emerald-700/70 dark:text-emerald-300/70";

function Text({ line, mark }: { line: Line; mark: string }) {
  if (!line.segs) return <>{line.text || "​"}</>;
  return <>{line.segs.map((s: Seg, i) => (s.changed ? <span key={i} className={mark}>{s.text}</span> : <Fragment key={i}>{s.text}</Fragment>))}{line.text ? "" : "​"}</>;
}

const cell = "px-2.5 py-px whitespace-pre-wrap break-all min-w-0";
const gutter = "select-none px-2 py-px text-right tabular-nums text-faint";

/** A row that hides a run of unchanged lines; click to show them. */
function Fold({ count, onOpen, span }: { count: number; onOpen: () => void; span: number }) {
  return (
    <button type="button" onClick={onOpen} style={{ gridColumn: `span ${span} / span ${span}` }}
      className="flex items-center justify-center gap-2 border-y border-line bg-sunk py-1 font-sans text-[12.5px] font-semibold text-indigo-600 transition hover:bg-indigo-500/10 dark:text-indigo-400">
      <ChevronsUpDown className="size-3.5" />Show {plural(count, "unchanged line")}
    </button>
  );
}

/** Splits a "same" block into visible head, hidden middle, visible tail. */
function foldSame<T>(rows: T[], first: boolean, last: boolean, collapse: boolean, open: boolean): { head: T[]; hidden: number; tail: T[] } {
  if (!collapse || open || rows.length <= CONTEXT * 2 + 2) return { head: rows, hidden: 0, tail: [] };
  const h = first ? 0 : CONTEXT;
  const t = last ? 0 : CONTEXT;
  if (rows.length - h - t < 3) return { head: rows, hidden: 0, tail: [] };
  return { head: rows.slice(0, h), hidden: rows.length - h - t, tail: rows.slice(rows.length - t) };
}

function LineView({ diff, view, collapse }: { diff: LineDiff; view: View; collapse: boolean }) {
  const [exp, setExp] = useState<{ d: LineDiff | null; s: Set<number> }>({ d: null, s: new Set() });
  const opened = exp.d === diff ? exp.s : new Set<number>();
  const open = (i: number) => setExp({ d: diff, s: new Set(opened).add(i) });
  const lastNo = Math.max(1, ...diff.blocks.flatMap((b) => (b.type === "same" ? [b.left.at(-1)?.no ?? 0, b.right.at(-1)?.no ?? 0] : [b.dels.at(-1)?.no ?? 0, b.adds.at(-1)?.no ?? 0])));
  const w = `${String(lastNo).length + 2}ch`;
  const rows: ReactNode[] = [];

  diff.blocks.forEach((b: Block, bi) => {
    if (b.type === "same") {
      const idx = b.left.map((_, i) => i);
      const f = foldSame(idx, bi === 0, bi === diff.blocks.length - 1, collapse, opened.has(bi));
      const same = (i: number) => {
        const L = b.left[i];
        const R = b.right[i];
        return view === "split" ? (
          <Fragment key={`${bi}-${i}`}>
            <span className={gutter}>{L.no}</span><span className={cx(cell, "border-r border-line")}>{L.text || "​"}</span>
            <span className={gutter}>{R.no}</span><span className={cell}>{R.text || "​"}</span>
          </Fragment>
        ) : (
          <Fragment key={`${bi}-${i}`}>
            <span className={gutter}>{L.no}</span><span className={gutter}>{R.no}</span><span className={cell}><span className="mr-2 select-none text-faint"> </span>{R.text || "​"}</span>
          </Fragment>
        );
      };
      f.head.forEach((i) => rows.push(same(i)));
      if (f.hidden) rows.push(<Fold key={`fold-${bi}`} count={f.hidden} onOpen={() => open(bi)} span={view === "split" ? 4 : 3} />);
      f.tail.forEach((i) => rows.push(same(i)));
      return;
    }
    if (view === "split") {
      b.rows.forEach(({ del: L, add: R }, i) => {
        rows.push(
          <Fragment key={`${bi}-c${i}`}>
            {L ? <><span className={cx(gutter, DEL_GUTTER)}>{L.no}</span><span className={cx(cell, DEL_ROW, "border-r border-line")}><Text line={L} mark={DEL_MARK} /></span></>
              : <><span className="bg-sunk" /><span className="border-r border-line bg-sunk" /></>}
            {R ? <><span className={cx(gutter, ADD_GUTTER)}>{R.no}</span><span className={cx(cell, ADD_ROW)}><Text line={R} mark={ADD_MARK} /></span></>
              : <><span className="bg-sunk" /><span className="bg-sunk" /></>}
          </Fragment>,
        );
      });
    } else {
      b.dels.forEach((L, i) => rows.push(
        <Fragment key={`${bi}-d${i}`}>
          <span className={cx(gutter, DEL_GUTTER)}>{L.no}</span><span className={cx(gutter, DEL_GUTTER)} />
          <span className={cx(cell, DEL_ROW)}><span className="mr-2 select-none font-bold">−</span><Text line={L} mark={DEL_MARK} /></span>
        </Fragment>,
      ));
      b.adds.forEach((R, i) => rows.push(
        <Fragment key={`${bi}-a${i}`}>
          <span className={cx(gutter, ADD_GUTTER)} /><span className={cx(gutter, ADD_GUTTER)}>{R.no}</span>
          <span className={cx(cell, ADD_ROW)}><span className="mr-2 select-none font-bold">+</span><Text line={R} mark={ADD_MARK} /></span>
        </Fragment>,
      ));
    }
  });

  return (
    <div className="max-h-[720px] overflow-auto rounded-xl border border-line bg-surface">
      {view === "split" && (
        <div className="sticky top-0 z-[1] grid border-b border-line bg-sunk text-[12px] font-semibold text-muted" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <span className="border-r border-line px-3 py-1.5">Original</span><span className="px-3 py-1.5">Changed</span>
        </div>
      )}
      <div role="table" aria-label="Differences" className="grid font-mono text-[12.5px] leading-[1.6]"
        style={{ gridTemplateColumns: view === "split" ? `${w} minmax(0,1fr) ${w} minmax(0,1fr)` : `${w} ${w} minmax(0,1fr)` }}>
        {rows}
      </div>
    </div>
  );
}

function TokenView({ diff, view }: { diff: TokenDiff; view: View }) {
  const box = "m-0 max-h-[720px] min-h-24 overflow-auto rounded-xl border border-line bg-surface px-3.5 py-3 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words";
  if (view === "unified") {
    return (
      <pre className={box} aria-label="Differences">
        {diff.parts.map((p, i) => p.added ? <ins key={i} className={cx(ADD_MARK, "no-underline")}>{p.value}</ins>
          : p.removed ? <del key={i} className={cx(DEL_MARK, "decoration-red-500/60")}>{p.value}</del>
          : <Fragment key={i}>{p.value}</Fragment>)}
      </pre>
    );
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[12px] font-semibold text-muted">Original</span>
        <pre className={box} aria-label="Original with removals">{diff.parts.filter((p) => !p.added).map((p, i) => p.removed ? <del key={i} className={cx(DEL_MARK, "no-underline")}>{p.value}</del> : <Fragment key={i}>{p.value}</Fragment>)}</pre>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[12px] font-semibold text-muted">Changed</span>
        <pre className={box} aria-label="Changed with additions">{diff.parts.filter((p) => !p.removed).map((p, i) => p.added ? <ins key={i} className={cx(ADD_MARK, "no-underline")}>{p.value}</ins> : <Fragment key={i}>{p.value}</Fragment>)}</pre>
      </div>
    </div>
  );
}

function TextCompare({ input }: ToolProps) {
  const [a, setA] = useState(() => input ?? ORIGINAL_SAMPLE);
  const [b, setB] = useState(() => (input ? "" : CHANGED_SAMPLE));
  useRecord(a); // the original side; reopening fills it in
  const [by, setBy] = useState<By>("lines");
  const [view, setView] = useState<View>(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "unified" : "split"));
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [collapse, setCollapse] = useState(true);
  const da = useDeferredValue(a);
  const db = useDeferredValue(b);
  const stale = da !== a || db !== b;
  const opts: DiffOptions = { ignoreWhitespace, ignoreCase };

  const result = useMemo(() => {
    if (!da && !db) return null;
    if (by === "lines") { const d = diffByLines(da, db, opts); return d ? { kind: "lines" as const, d } : { kind: "slow" as const }; }
    const d = diffByTokens(da, db, by, opts);
    return d ? { kind: "tokens" as const, d } : { kind: "slow" as const };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [da, db, by, ignoreWhitespace, ignoreCase]);

  const d = result && result.kind !== "slow" ? result.d : null;
  const identical = d ? d.added === 0 && d.removed === 0 : false;
  const changes = result?.kind === "lines" ? result.d.blocks.filter((x) => x.type === "change").length : null;
  const unit = by === "lines" ? "line" : by === "words" ? "word" : "character";
  const ignoring = [ignoreWhitespace && "whitespace", ignoreCase && "case"].filter(Boolean).join(" and ");

  return (
    <Stack>
      <Cols>
        <Pane title="Original" actions={<OpenFileButton onText={(t) => setA(t)} />}>
          <Field label="Original text" htmlFor="cmp-a" action={<LinkButton onClick={() => setA("")}>Clear</LinkButton>}>
            <CodeArea id="cmp-a" value={a} wrap="off" onChange={(e) => setA(e.target.value)} placeholder="Paste the original text" />
          </Field>
        </Pane>
        <Pane title="Changed" actions={<OpenFileButton onText={(t) => setB(t)} />}>
          <Field label="Changed text" htmlFor="cmp-b" action={<LinkButton onClick={() => setB("")}>Clear</LinkButton>}>
            <CodeArea id="cmp-b" value={b} wrap="off" onChange={(e) => setB(e.target.value)} placeholder="Paste the changed text" />
          </Field>
        </Pane>
      </Cols>

      <Pane title="Differences" actions={<>
        <Button size="sm" onClick={() => { setA(b); setB(a); }}><ArrowLeftRight />Swap</Button>
        <DownloadButton size="sm" label="Download patch" filename="changes.diff" mime="text/x-diff" data={() => unifiedPatch(a, b)} />
        <CopyButton size="sm" label="Copy patch" text={() => unifiedPatch(a, b)} />
      </>}>
        <Row>
          <Segmented value={by} onChange={setBy} options={[{ value: "lines", label: "Lines" }, { value: "words", label: "Words" }, { value: "chars", label: "Characters" }]} />
          <Segmented value={view} onChange={setView} options={[{ value: "split", label: "Side by side" }, { value: "unified", label: by === "lines" ? "Unified" : "Inline" }]} />
        </Row>
        <Row>
          <Checkbox checked={ignoreWhitespace} onChange={setIgnoreWhitespace} label="Ignore whitespace" />
          <Checkbox checked={ignoreCase} onChange={setIgnoreCase} label="Ignore case" />
          {by === "lines" && <Checkbox checked={collapse} onChange={setCollapse} label="Hide unchanged lines" />}
        </Row>
        {!result && <Status>Paste two texts to compare them.</Status>}
        {result?.kind === "slow" && <Status kind="warn">The texts are too different to compare by {by === "chars" ? "characters" : by} quickly. Try comparing by lines.</Status>}
        {d && identical && <Status kind="ok">The texts are identical{ignoring ? `, ignoring ${ignoring}` : ""}.</Status>}
        {d && !identical && (
          <Status kind="info">
            {changes !== null ? `${plural(changes, "change")}: ` : ""}{plural(d.added, unit)} added, {plural(d.removed, unit)} removed{ignoring ? `, ignoring ${ignoring}` : ""}.
          </Status>
        )}
        <Figs items={[
          { label: "Added", value: <span className="text-emerald-700 dark:text-emerald-400">{d ? "+" + d.added.toLocaleString("en-US") : "–"}</span> },
          { label: "Removed", value: <span className="text-red-600 dark:text-red-400">{d ? "−" + d.removed.toLocaleString("en-US") : "–"}</span> },
          { label: `Unchanged ${unit}s`, value: d ? d.unchanged.toLocaleString("en-US") : "–" },
          { label: "Similarity", value: d ? `${Math.round((d.unchanged / Math.max(1, d.unchanged + Math.max(d.added, d.removed))) * 100)}%` : "–" },
        ]} />
        <div className={cx("transition-opacity", stale && "opacity-60")}>
          {result?.kind === "lines" && <LineView diff={result.d} view={view} collapse={collapse} />}
          {result?.kind === "tokens" && <TokenView diff={result.d} view={view} />}
        </div>
        <Note>
          {by === "lines" ? "Changed lines show the changed words in a stronger colour. " : ""}
          {ignoreWhitespace ? (by === "lines" ? "Ignore whitespace treats runs of spaces and tabs as one and ignores them at line ends. " : "Whitespace differences are not shown. ") : ""}
          Copy patch gives a standard unified diff of the raw texts.
        </Note>
      </Pane>
    </Stack>
  );
}

export const textCompare: ToolDef = {
  id: "text-compare",
  cat: "data",
  name: "Text compare",
  desc: "Compare two texts by line, word or character, side by side or unified.",
  keywords: "diff compare text difference changes side by side unified patch merge config",
  icon: GitCompare,
  component: TextCompare,
};
