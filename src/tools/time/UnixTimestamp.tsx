/** Unix timestamp: live clock, timestamp -> dates in several zones, date -> timestamp. */
import { useMemo, useState } from "react";
import { ArrowUp, Clock, Pause, Play } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Button, Cols, Field, LinkButton, Note, Pane, Segmented, Select, Stack, Status, TextInput } from "../../components/ui";
import {
  PHNOM_PENH, UNIT_LABEL, allUnits, dayOfYear, detectTimestamp, formatOffset, formatWall, isoInZone, isoWeek, localZone, offsetMinutes,
  parseLocalInput, parseTimestamp, relativeTime, rfc2822, toLocalInput, wallTime, wallToEpoch, type Parsed, type TsUnit,
} from "./timefmt";
import { CopyTable, IconCopy, useNow, type CopyRowItem } from "./parts";

const ZONES = [
  "UTC", PHNOM_PENH, "Asia/Bangkok", "Asia/Ho_Chi_Minh", "Asia/Singapore", "Asia/Shanghai", "Asia/Tokyo", "Asia/Seoul", "Asia/Kolkata", "Asia/Dubai",
  "Europe/London", "Europe/Paris", "America/New_York", "America/Chicago", "America/Los_Angeles", "Australia/Sydney",
];

const DIGITS: Record<TsUnit, string> = { s: "10 digits", ms: "13 digits", us: "16 digits", ns: "19 digits" };

/* ---------- live clock ---------- */

function Big({ label, value, copy }: { label: string; value: string; copy: () => string }) {
  return (
    <div className="min-w-0 flex-1 basis-40 rounded-xl border border-line bg-sunk px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-muted">{label}</span>
        <IconCopy text={copy} label={`Copy ${label.toLowerCase()}`} />
      </div>
      <div className="truncate font-mono text-[22px] font-bold tracking-tight tabular-nums">{value}</div>
    </div>
  );
}

function NowCard({ onUse }: { onUse: (v: string) => void }) {
  const [running, setRunning] = useState(true);
  const now = useNow(50, running);
  const s = String(Math.floor(now / 1000));
  const ms = String(now);
  return (
    <Pane title="Now" actions={<>
      <Button size="sm" variant="ghost" onClick={() => setRunning(!running)} aria-pressed={!running}>{running ? <><Pause />Pause</> : <><Play />Resume</>}</Button>
      <Button size="sm" onClick={() => onUse(String(Math.floor(Date.now() / 1000)))}><ArrowUp />Use</Button>
    </>}>
      <div className="flex flex-wrap gap-2" aria-live="off">
        <Big label="Seconds" value={s} copy={() => (running ? String(Math.floor(Date.now() / 1000)) : s)} />
        <Big label="Milliseconds" value={ms} copy={() => (running ? String(Date.now()) : ms)} />
      </div>
      <p className="m-0 font-mono text-[12.5px] text-muted tabular-nums">
        {formatWall(now, "UTC", false)} UTC · {formatWall(now, PHNOM_PENH, false)} Phnom Penh
      </p>
    </Pane>
  );
}

/* ---------- date -> timestamp ---------- */

function DateToTs({ onUse }: { onUse: (v: string) => void }) {
  const [zone, setZone] = useState("");
  const tz = zone || undefined;
  const [val, setVal] = useState(() => toLocalInput(Date.now(), tz));
  const w = parseLocalInput(val);
  const ms = w ? wallToEpoch(w, tz) : NaN;
  const ok = w && !isNaN(ms) && Math.abs(ms) <= 8.64e15;
  const back = ok ? wallTime(ms, tz) : null;
  const shifted = ok && back && (back.h !== w.h || back.mi !== w.mi || back.d !== w.d);
  const sec = ok ? (ms % 1000 === 0 ? String(ms / 1000) : (ms / 1000).toFixed(3)) : "";
  const zoneName = zone || localZone();

  return (
    <Pane title="Date to timestamp">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date and time" htmlFor="ts-date" action={<LinkButton onClick={() => setVal(toLocalInput(Date.now(), tz))}>Now</LinkButton>}>
          <TextInput id="ts-date" type="datetime-local" step={1} mono value={val} onChange={(e) => setVal(e.target.value)} />
        </Field>
        <Field label="Time zone" htmlFor="ts-zone">
          <Select id="ts-zone" value={zone} onChange={(e) => setZone(e.target.value)} className="h-11 w-full">
            <option value="">Local ({localZone()})</option>
            {ZONES.map((z) => <option key={z} value={z}>{z === PHNOM_PENH ? "Asia/Phnom_Penh (UTC+7)" : z}</option>)}
          </Select>
        </Field>
      </div>
      {!w ? <Status kind="err">Pick a date and time.</Status> : !ok ? <Status kind="err">That date is out of range.</Status> : (
        <>
          <CopyTable label="Timestamps" rows={[
            { k: "Seconds", v: sec, copy: sec },
            { k: "Milliseconds", v: String(ms), copy: String(ms) },
            { k: "ISO 8601", v: isoInZone({ ms, ns: BigInt(ms) * 1_000_000n }, "UTC"), copy: isoInZone({ ms, ns: BigInt(ms) * 1_000_000n }, "UTC") },
          ]} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Status kind={shifted ? "warn" : "info"}>
              {shifted ? `That time does not exist in ${zoneName} (clock change); read as ${formatWall(ms, tz, false)}.`
                : `${zoneName} is UTC${formatOffset(offsetMinutes(ms, tz))} on that date.`}
            </Status>
            <Button size="sm" onClick={() => onUse(String(ms))}><ArrowUp />Inspect</Button>
          </div>
        </>
      )}
    </Pane>
  );
}

/* ---------- tool ---------- */

function UnixTimestamp({ input }: ToolProps) {
  const [text, setText] = useState(() => (input && input.trim() ? input.trim() : String(Math.floor(Date.now() / 1000))));
  useRecord(text);
  const [unit, setUnit] = useState<TsUnit | "auto">("auto");
  const now = useNow(1000);

  const parsed = useMemo((): { p: Parsed | null; error: string | null } => {
    if (!text.trim()) return { p: null, error: null };
    try { return { p: parseTimestamp(text, unit), error: null }; } catch (e) { return { p: null, error: (e as Error).message }; }
  }, [text, unit]);
  const p = parsed.p;

  const rows = useMemo((): CopyRowItem[] => {
    if (!p) return [];
    const { ms } = p.instant;
    const lz = localZone();
    const lo = offsetMinutes(ms);
    const lw = wallTime(ms);
    const wk = isoWeek(lw.y, lw.mo, lw.d);
    const utcDay = wallTime(ms, "UTC").weekday;
    const u = allUnits(p.instant);
    const sub = ms % 1000 !== 0;
    return [
      { k: "UTC", v: formatWall(ms, "UTC", sub) + " UTC", copy: formatWall(ms, "UTC", sub) },
      { k: "Local", v: `${formatWall(ms, undefined, sub)} UTC${formatOffset(lo)}`, sub: lz, copy: formatWall(ms, undefined, sub) },
      { k: "Phnom Penh", v: `${formatWall(ms, PHNOM_PENH, sub)} UTC+07:00`, sub: "Asia/Phnom_Penh", copy: formatWall(ms, PHNOM_PENH, sub) },
      { k: "ISO 8601", v: isoInZone(p.instant, "UTC"), copy: isoInZone(p.instant, "UTC") },
      { k: "ISO 8601, +07:00", v: isoInZone(p.instant, PHNOM_PENH), copy: isoInZone(p.instant, PHNOM_PENH) },
      { k: "RFC 2822", v: rfc2822(ms, PHNOM_PENH), copy: rfc2822(ms, PHNOM_PENH) },
      { k: "HTTP date", v: new Date(ms).toUTCString(), copy: new Date(ms).toUTCString() },
      { k: "Relative", v: relativeTime(ms, now), mono: false, copy: relativeTime(ms, now) },
      { k: "Day", v: `${lw.weekday}${utcDay !== lw.weekday ? ` (${utcDay} in UTC)` : ""}`, mono: false, sub: `ISO week ${wk.week}${wk.year !== lw.y ? ` of ${wk.year}` : ""}, day ${dayOfYear(lw.y, lw.mo, lw.d)} of the year`, copy: lw.weekday },
      { k: "Seconds", v: u.s, copy: u.s },
      { k: "Milliseconds", v: u.ms, copy: u.ms },
      { k: "Microseconds", v: u.us, copy: u.us },
      { k: "Nanoseconds", v: u.ns, copy: u.ns },
    ];
  }, [p, now]);

  const readAs = p?.kind === "number"
    ? `Read as ${UNIT_LABEL[p.unit!]}${unit === "auto" ? ` (${p.detected === "s" && /\./.test(text) ? "has a decimal point" : DIGITS[p.detected!]})` : ""}.`
    : p ? `Read as ${p.format}.` : "";

  return (
    <Cols wide="left">
      <Pane title="Timestamp to date">
        <Field label="Timestamp or date" htmlFor="ts-in"
          action={<span className="flex gap-1"><LinkButton onClick={() => setText(String(Math.floor(Date.now() / 1000)))}>Now</LinkButton><LinkButton onClick={() => setText("")}>Clear</LinkButton></span>}>
          <TextInput id="ts-in" mono value={text} onChange={(e) => setText(e.target.value)} placeholder="1765335845, 1765335845000 or 2026-12-10T10:04:05+07:00" />
        </Field>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-[13px] font-semibold text-muted" id="ts-unit-label">Unit</span>
          <div aria-labelledby="ts-unit-label">
            <Segmented size="sm" value={unit} onChange={setUnit} options={[
              { value: "auto", label: "Auto" }, { value: "s", label: "s" }, { value: "ms", label: "ms" }, { value: "us", label: "µs" }, { value: "ns", label: "ns" },
            ]} />
          </div>
        </div>
        {!text.trim() ? <Status>Enter a Unix timestamp (any unit) or paste an ISO 8601 or RFC 2822 date.</Status>
          : parsed.error ? <Status kind="err">{parsed.error}</Status>
          : <>
              <Status kind="ok">{readAs}{p?.kind === "date" && unit !== "auto" ? " The unit switch applies to numbers only." : ""}</Status>
              {p?.note && <Status kind="warn">{p.note}</Status>}
            </>}
        {p && (
          <>
            <div className="rounded-xl border border-line bg-sunk px-4 py-3">
              <div className="text-[12px] font-medium text-muted">Phnom Penh</div>
              <div className="mt-0.5 font-mono text-[20px] font-bold tracking-tight tabular-nums">{formatWall(p.instant.ms, PHNOM_PENH, false)}</div>
              <div className="text-[13px] text-muted">{wallTime(p.instant.ms, PHNOM_PENH).weekday}, {relativeTime(p.instant.ms, now)}</div>
            </div>
            <CopyTable label="Converted dates" rows={rows} />
          </>
        )}
      </Pane>
      <Stack>
        <NowCard onUse={setText} />
        <DateToTs onUse={(v) => { setText(v); setUnit("auto"); }} />
        <Note>Seconds are what Unix, JWT <code>exp</code>/<code>iat</code> and most APIs use. JavaScript <code>Date.now()</code> and Java <code>System.currentTimeMillis()</code> give milliseconds.</Note>
      </Stack>
    </Cols>
  );
}

export const unixTimestamp: ToolDef = {
  id: "unix-timestamp",
  cat: "time",
  name: "Unix timestamp",
  desc: "Convert epoch seconds, ms, µs or ns to dates in UTC, local and Phnom Penh time, and back.",
  keywords: "unix epoch timestamp time date convert seconds milliseconds iso 8601 rfc 2822 utc timezone phnom penh now",
  icon: Clock,
  sample: { label: "Timestamp", text: String(Date.UTC(2026, 10, 28, 3, 15, 0) / 1000) },
  detect: detectTimestamp,
  component: UnixTimestamp,
};
