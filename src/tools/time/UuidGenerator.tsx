/** UUID generator (v4, v7, nil, max) with formatting options, and a UUID inspector. */
import { useMemo, useState } from "react";
import { Fingerprint, RefreshCw } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Button, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Field, Figs, LinkButton, Note, Pane, Segmented, Select, Stack, Status, TextInput, cx } from "../../components/ui";
import { useStored } from "../../lib/store";
import { plural } from "../../lib/bytes";
import {
  MAX_UUID, NIL_UUID, SAMPLE_UUID_V7, formatUuid, inspectUuid, joinUuids, makeV7Generator, normalizeUuid, uuidProblem, uuidV4, type UuidInfo, type Wrap,
} from "./uuid";
import { PHNOM_PENH, formatWall, relativeTime } from "./timefmt";
import { CopyTable, useNow } from "./parts";

type Version = "v4" | "v7" | "nil" | "max";
interface Opts { version: Version; count: string; upper: boolean; hyphens: boolean; wrap: Wrap; as: "lines" | "json" | "csv" }
const DEFAULTS: Opts = { version: "v4", count: "10", upper: false, hyphens: true, wrap: "none", as: "lines" };

function generate(version: Version, n: number): string[] {
  if (version === "nil") return Array(n).fill(NIL_UUID);
  if (version === "max") return Array(n).fill(MAX_UUID);
  if (version === "v7") { const g = makeV7Generator(); return Array.from({ length: n }, g); }
  return Array.from({ length: n }, uuidV4);
}

/* ---------- coloured layout ---------- */

const KIND_CLASS: Record<UuidInfo["parts"][number]["kind"], string> = {
  time: "text-sky-600 dark:text-sky-400",
  ver: "text-violet-600 dark:text-violet-400 font-bold underline decoration-2 underline-offset-4",
  var: "text-rose-600 dark:text-rose-400 font-bold underline decoration-2 underline-offset-4",
  rand: "text-emerald-700 dark:text-emerald-400",
  node: "text-amber-700 dark:text-amber-400",
  seq: "text-rose-600 dark:text-rose-400",
  data: "text-muted",
};
const KIND_LABEL: Record<UuidInfo["parts"][number]["kind"], string> = {
  time: "Timestamp", ver: "Version", var: "Variant", rand: "Random", node: "Node", seq: "Variant + clock sequence", data: "Data",
};

function Layout({ info }: { info: UuidInfo }) {
  const chars: { ch: string; kind: UuidInfo["parts"][number]["kind"] }[] = [];
  for (const p of info.parts) for (const ch of p.hex) chars.push({ ch, kind: p.kind });
  const kinds = [...new Set(info.parts.map((p) => p.kind))];
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-xl border border-line bg-sunk px-4 py-3 font-mono text-[17px] font-semibold tracking-wide whitespace-nowrap" aria-label="UUID fields">
        {chars.map((c, i) => <span key={i}>{[8, 12, 16, 20].includes(i) && <span className="text-faint">-</span>}<span className={KIND_CLASS[c.kind]}>{c.ch}</span></span>)}
      </div>
      <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
        {kinds.map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className={cx("size-2.5 rounded-sm bg-current no-underline", KIND_CLASS[k])} />{KIND_LABEL[k]}</span>)}
      </p>
    </div>
  );
}

/* ---------- inspector ---------- */

function Inspector({ initial, firstGenerated }: { initial: string; firstGenerated: string }) {
  const [text, setText] = useState(initial);
  useRecord(text);
  const now = useNow(1000);
  const info = useMemo(() => (text.trim() ? inspectUuid(text) : null), [text]);
  const c = info?.canonical ?? "";

  const rows = info ? [
    { k: "Canonical", v: c, copy: c },
    ...(info.timeMs != null ? [
      { k: "Created", v: `${formatWall(info.timeMs, "UTC", info.timeMs % 1000 !== 0)} UTC`, sub: `${formatWall(info.timeMs, PHNOM_PENH, info.timeMs % 1000 !== 0)} Phnom Penh, ${relativeTime(info.timeMs, now)}`, copy: new Date(info.timeMs).toISOString() },
      { k: "Unix ms", v: String(info.timeMs), copy: String(info.timeMs) },
    ] : []),
    ...(info.ticks != null ? [{ k: "Gregorian ticks", v: info.ticks.toString(), sub: "100 ns intervals since 1582-10-15", copy: info.ticks.toString() }] : []),
    ...(info.clockSeq != null ? [{ k: "Clock sequence", v: String(info.clockSeq), copy: String(info.clockSeq) }] : []),
    ...(info.node ? [{ k: "Node", v: info.node, sub: (parseInt(info.node.slice(0, 2), 16) & 1) ? "Random node ID (multicast bit set)" : "Usually the MAC address of the machine that made it", copy: info.node }] : []),
    { k: "Uppercase", v: c.toUpperCase(), copy: c.toUpperCase() },
    { k: "No hyphens", v: c.replace(/-/g, ""), copy: c.replace(/-/g, "") },
    { k: "URN", v: `urn:uuid:${c}`, copy: `urn:uuid:${c}` },
  ] : [];

  return (
    <Pane title="Inspect a UUID">
      <Field label="UUID" htmlFor="uuid-in"
        action={<span className="flex gap-1"><LinkButton onClick={() => setText(firstGenerated)}>Use first generated</LinkButton><LinkButton onClick={() => setText("")}>Clear</LinkButton></span>}>
        <TextInput id="uuid-in" mono value={text} onChange={(e) => setText(e.target.value)} placeholder="0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b, with or without hyphens or braces" />
      </Field>
      {!text.trim() ? <Status>Paste a UUID to see its version, variant and embedded time.</Status>
        : !info ? <Status kind="err">Not a valid UUID. {uuidProblem(text)}</Status>
        : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Status kind={info.variant === "RFC 9562" || info.special ? "ok" : "warn"}>Valid UUID. {info.versionName}.</Status>
              {!info.special && <Badge kind="brand">Version {info.version}</Badge>}
              <Badge kind={info.variant === "RFC 9562" ? "ok" : "warn"}>{info.special ? "Special" : `${info.variant} variant`}</Badge>
              {normalizeUuid(text) !== text.trim() && <Badge>Normalised</Badge>}
            </div>
            <Cols>
              <Stack gap="gap-3">
                <Layout info={info} />
                {info.version === 4 && !info.special && <Note>122 random bits. The chance of two v4 UUIDs ever colliding is negligible.</Note>}
                {info.version === 7 && !info.special && <Note>The first 48 bits are Unix milliseconds, so v7 UUIDs sort by creation time. Good for database keys.</Note>}
                {(info.version === 1 || info.version === 6) && !info.special && <Note>Time-based UUIDs can reveal when, and on which machine, they were made.</Note>}
              </Stack>
              <CopyTable label="UUID details" rows={rows} />
            </Cols>
          </>
        )}
    </Pane>
  );
}

/* ---------- tool ---------- */

function UuidGenerator({ input }: ToolProps) {
  const [opts, setOpts] = useStored<Opts>("uuid-opts", DEFAULTS);
  const o = { ...DEFAULTS, ...opts };
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setOpts({ ...o, [k]: v });
  const [nonce, setNonce] = useState(0);

  const n = Number(o.count);
  const countOk = /^\d+$/.test(o.count.trim()) && n >= 1 && n <= 1000;
  // nonce re-runs generation on "Regenerate"
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => (countOk ? generate(o.version, n) : []), [o.version, n, countOk, nonce]);
  const out = useMemo(() => joinUuids(list, o, o.as), [list, o.upper, o.hyphens, o.wrap, o.as]); // eslint-disable-line react-hooks/exhaustive-deps
  const each = list[0] ? formatUuid(list[0], o.as === "json" ? { ...o, wrap: o.wrap === "braces" ? "braces" : "none" } : o).length : 0;

  const inspector = <Inspector initial={input && input.trim() ? input.trim() : SAMPLE_UUID_V7} firstGenerated={list[0] ?? ""} />;

  return (
    <Stack>
      {input && inspector}
      <Cols wide="right">
        <Pane title="Generate">
          <Field label="Version">
            <Segmented value={o.version} onChange={(v) => set("version", v)} options={[
              { value: "v4", label: "v4 random" }, { value: "v7", label: "v7 time-ordered" }, { value: "nil", label: "Nil" }, { value: "max", label: "Max" },
            ]} />
          </Field>
          <Field label="How many" htmlFor="uuid-count" hint="1 to 1000.">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-28"><TextInput id="uuid-count" type="number" min={1} max={1000} mono value={o.count} onChange={(e) => set("count", e.target.value)} /></div>
              {[1, 10, 100, 1000].map((c) => <Button key={c} size="sm" variant={String(c) === o.count ? "primary" : "secondary"} onClick={() => set("count", String(c))}>{c}</Button>)}
            </div>
          </Field>
          <Field label="Format">
            <div className="flex flex-col gap-2.5">
              <Checkbox checked={o.upper} onChange={(v) => set("upper", v)} label="Uppercase" />
              <Checkbox checked={!o.hyphens} onChange={(v) => set("hyphens", !v)} label="No hyphens" />
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Wrap each in" htmlFor="uuid-wrap">
              <Select id="uuid-wrap" value={o.wrap} onChange={(e) => set("wrap", e.target.value as Wrap)} className="w-full">
                <option value="none">Nothing</option>
                <option value="braces">Braces {"{ }"}</option>
                <option value="double">Double quotes " "</option>
                <option value="single">Single quotes ' '</option>
              </Select>
            </Field>
            <Field label="List as" htmlFor="uuid-as">
              <Select id="uuid-as" value={o.as} onChange={(e) => set("as", e.target.value as Opts["as"])} className="w-full">
                <option value="lines">One per line</option>
                <option value="json">JSON array</option>
                <option value="csv">Comma separated</option>
              </Select>
            </Field>
          </div>
          {o.as === "json" && (o.wrap === "double" || o.wrap === "single") && <Note>JSON strings are already quoted, so the extra quotes are left out.</Note>}
        </Pane>

        <Pane title={countOk ? `${plural(list.length, "UUID")}${o.version === "v4" || o.version === "v7" ? `, ${o.version}` : ""}` : "UUIDs"} actions={<>
          <Button onClick={() => setNonce(nonce + 1)} disabled={!countOk || o.version === "nil" || o.version === "max"}><RefreshCw />Regenerate</Button>
          <DownloadButton filename={o.as === "json" ? "uuids.json" : "uuids.txt"} mime={o.as === "json" ? "application/json" : "text/plain"} data={() => out + "\n"} label="Download" />
          <CopyButton text={out} label={list.length > 1 ? "Copy all" : "Copy"} />
        </>}>
          <CodeArea readOnly size="md" value={out} aria-label="Generated UUIDs" className="min-h-72" />
          {!countOk ? <Status kind="err">Enter a count from 1 to 1000.</Status>
            : <Status kind="ok">{o.version === "v7" ? "Time-ordered: sorted by creation, monotonic within the same millisecond." : o.version === "v4" ? "Made with the browser's secure random generator (crypto.getRandomValues)." : o.version === "nil" ? "The nil UUID: all 128 bits zero." : "The max UUID: all 128 bits one (RFC 9562)."}</Status>}
          <Figs items={[
            { label: "Count", value: list.length },
            { label: "Random bits", value: o.version === "v4" ? 122 : o.version === "v7" ? 74 : 0 },
            { label: "Characters each", value: each || "–" },
            { label: "Total", value: plural(out.length, "char") },
          ]} />
        </Pane>
      </Cols>
      {!input && inspector}
    </Stack>
  );
}

export const uuidGenerator: ToolDef = {
  id: "uuid-generator",
  cat: "time",
  name: "UUID generator",
  desc: "Generate v4 and v7 UUIDs in bulk, and inspect any UUID's version and time.",
  keywords: "uuid guid generate random v4 v7 time ordered nil inspect decode rfc 9562 4122 id",
  icon: Fingerprint,
  sample: { label: "UUID v7", text: SAMPLE_UUID_V7 },
  detect(text) {
    const t = text.trim();
    if (t.length < 32 || t.length > 47) return null;
    if (!/^(urn:uuid:)?\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i.test(t)) return null;
    const i = inspectUuid(t);
    if (!i) return null;
    if (i.special) return { score: 0.8, note: i.special === "nil" ? "Nil UUID" : "Max UUID" };
    if (i.variant !== "RFC 9562") return { score: 0.8, note: `UUID, ${i.variant} variant` };
    return { score: 0.8, note: i.timeMs != null ? `UUID v${i.version} created ${formatWall(i.timeMs, "UTC", false)} UTC` : `UUID v${i.version}` };
  },
  component: UuidGenerator,
};
