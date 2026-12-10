/** Collapsible tree view of a JSON value. Children render only when expanded; long arrays page by 100. */
import { memo, useState } from "react";
import { ChevronRight, Link2 } from "lucide-react";
import { cx } from "../../components/ui";
import { copyText } from "../../lib/browser";
import { isPlainObject, JsonNum, pathOf, type JsonValue } from "./json";

const PAGE = 100;

export function JsonTree({ value, expandDepth = 2, sortKeys = false }: { value: JsonValue; expandDepth?: number; sortKeys?: boolean }) {
  return (
    <div role="tree" aria-label="JSON tree" className="max-h-[640px] min-h-56 overflow-auto rounded-xl border border-line bg-sunk py-2 font-mono text-[13px] leading-[1.7]">
      <Node name={null} value={value} path={[]} depth={0} expandDepth={expandDepth} sortKeys={sortKeys} last />
    </div>
  );
}

function Leaf({ v }: { v: JsonValue }) {
  if (v === null) return <span className="text-violet-600 dark:text-violet-400">null</span>;
  if (v instanceof JsonNum) return <span className="text-amber-700 dark:text-amber-300">{v.raw}</span>;
  if (typeof v === "number") return <span className="text-amber-700 dark:text-amber-300">{String(v)}</span>;
  if (typeof v === "boolean") return <span className="text-violet-600 dark:text-violet-400">{String(v)}</span>;
  return <span className="break-all text-emerald-700 dark:text-emerald-400">{JSON.stringify(v)}</span>;
}

const Key = ({ name }: { name: string | number }) =>
  typeof name === "number"
    ? <span className="text-faint">{name}: </span>
    : <><span className="text-indigo-700 dark:text-indigo-300">{JSON.stringify(name)}</span><span className="text-faint">: </span></>;

const Node = memo(function Node({ name, value, path, depth, expandDepth, sortKeys, last }: {
  name: string | number | null; value: JsonValue; path: (string | number)[]; depth: number; expandDepth: number; sortKeys: boolean; last: boolean;
}) {
  const isArr = Array.isArray(value);
  const isObj = isPlainObject(value);
  const [open, setOpen] = useState(depth < expandDepth);
  const [shown, setShown] = useState(PAGE);
  const pad = { paddingLeft: `${depth * 1.15 + 0.6}rem` };
  const comma = last ? "" : ",";

  const copyPath = (
    <button type="button" aria-label={`Copy path ${pathOf(path)}`} title={`Copy path ${pathOf(path)}`}
      onClick={(e) => { e.stopPropagation(); copyText(pathOf(path)); }}
      className="ml-2 inline-grid size-5 place-items-center rounded align-middle text-faint opacity-0 transition hover:bg-surface hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 [&_svg]:size-3.5">
      <Link2 />
    </button>
  );

  if (!isArr && !isObj) {
    return (
      <div role="treeitem" className="group pr-3 hover:bg-indigo-500/[.06]" style={pad}>
        <span className="inline-block w-4" />
        {name !== null && <Key name={name} />}
        <Leaf v={value} />{comma}
        {path.length > 0 && copyPath}
      </div>
    );
  }

  const keys = isArr ? null : sortKeys ? Object.keys(value).sort() : Object.keys(value);
  const count = isArr ? (value as JsonValue[]).length : keys!.length;
  const [o, c] = isArr ? ["[", "]"] : ["{", "}"];
  if (count === 0) {
    return (
      <div role="treeitem" className="group pr-3 hover:bg-indigo-500/[.06]" style={pad}>
        <span className="inline-block w-4" />
        {name !== null && <Key name={name} />}<span className="text-muted">{o}{c}</span>{comma}
      </div>
    );
  }
  const summary = isArr ? `${count.toLocaleString("en-US")} item${count === 1 ? "" : "s"}` : `${count.toLocaleString("en-US")} key${count === 1 ? "" : "s"}`;
  const limit = Math.min(count, shown);

  return (
    <div role="treeitem" aria-expanded={open}>
      <div className="group cursor-pointer select-none pr-3 hover:bg-indigo-500/[.06]" style={pad} onClick={() => setOpen(!open)}>
        <button type="button" aria-label={open ? "Collapse" : "Expand"} className="inline-grid w-4 place-items-center align-middle text-faint"
          onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
          <ChevronRight className={cx("size-3.5 transition-transform", open && "rotate-90")} />
        </button>
        {name !== null && <Key name={name} />}
        <span className="text-muted">{o}</span>
        {!open && <><span className="mx-1 rounded bg-surface px-1.5 text-[11.5px] text-muted ring-1 ring-line">{summary}</span><span className="text-muted">{c}</span>{comma}</>}
        {open && <span className="ml-2 text-[11.5px] text-faint">{summary}</span>}
        {copyPath}
      </div>
      {open && (
        <div role="group">
          {Array.from({ length: limit }, (_, k) => {
            const key = isArr ? k : keys![k];
            const child = isArr ? (value as JsonValue[])[k] : (value as Record<string, JsonValue>)[key as string];
            return <Node key={String(key)} name={key} value={child} path={[...path, key]} depth={depth + 1} expandDepth={expandDepth} sortKeys={sortKeys} last={k === count - 1} />;
          })}
          {limit < count && (
            <div style={{ paddingLeft: `${(depth + 1) * 1.15 + 0.6}rem` }} className="py-0.5">
              <button type="button" onClick={() => setShown(shown + PAGE * 5)}
                className="rounded-md px-1.5 font-sans text-[12.5px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10">
                Show {Math.min(PAGE * 5, count - limit).toLocaleString("en-US")} more of {(count - limit).toLocaleString("en-US")} remaining
              </button>
            </div>
          )}
          <div className="pr-3 text-muted" style={pad}><span className="inline-block w-4" />{c}{comma}</div>
        </div>
      )}
    </div>
  );
});
