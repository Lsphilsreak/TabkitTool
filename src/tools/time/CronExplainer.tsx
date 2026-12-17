import { useMemo, useState } from "react";
import { CalendarClock } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { CopyButton, Field, Note, Pane, Segmented, Stack, Status, TextInput, cx } from "../../components/ui";
import { useStored } from "../../lib/store";
import { Chips } from "../data/shared";
import { describeCron, detectCron, nextRuns, parseCron, type Cron, type CronField } from "./cron";
import { PHNOM_PENH, formatOffset, formatWall, localZone, offsetMinutes, relativeTime, wallTime } from "./timefmt";
import { useNow } from "./parts";

const EXAMPLES = [
  { value: "*/5 * * * *", label: "Every 5 minutes" },
  { value: "0 9 * * 1-5", label: "Weekdays 09:00" },
  { value: "*/15 9-17 * * 1-5", label: "Office hours" },
  { value: "0 0 * * *", label: "Midnight daily" },
  { value: "0 0 1 * *", label: "1st of the month" },
  { value: "30 8 * * 1", label: "Mondays 08:30" },
  { value: "0 */6 * * *", label: "Every 6 hours" },
  { value: "0 0 1 1 *", label: "New Year" },
  { value: "*/30 * * * * *", label: "Every 30 s (6 fields)" },
];

type Zone = "pp" | "utc" | "local";
const zoneOf = (z: Zone) => (z === "pp" ? PHNOM_PENH : z === "utc" ? "UTC" : undefined);

const FIELD_STYLE = [
  "from-sky-500/15 to-sky-500/5 text-sky-700 ring-sky-500/25 dark:text-sky-300",
  "from-violet-500/15 to-violet-500/5 text-violet-700 ring-violet-500/25 dark:text-violet-300",
  "from-amber-500/15 to-amber-500/5 text-amber-700 ring-amber-500/25 dark:text-amber-300",
  "from-rose-500/15 to-rose-500/5 text-rose-700 ring-rose-500/25 dark:text-rose-300",
  "from-emerald-500/15 to-emerald-500/5 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  "from-slate-500/15 to-slate-500/5 text-slate-700 ring-slate-500/25 dark:text-slate-300",
];

function summary(f: CronField, label: string): string {
  if (f.any) return "any";
  if (f.values.length > 6) return `${f.values.length} ${label}s`;
  return f.values.join(", ");
}

function Fields({ c }: { c: Cron }) {
  const cells: { name: string; f: CronField; unit: string }[] = [
    ...(c.seconds ? [{ name: "Second", f: c.seconds, unit: "value" }] : []),
    { name: "Minute", f: c.minute, unit: "value" },
    { name: "Hour", f: c.hour, unit: "value" },
    { name: "Day", f: c.dom, unit: "day" },
    { name: "Month", f: c.month, unit: "month" },
    { name: "Weekday", f: c.dow, unit: "day" },
  ];
  return (
    <div className={cx("grid gap-2", cells.length === 6 ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-5")}>
      {cells.map((x, i) => (
        <div key={x.name} style={{ animationDelay: `${i * 50}ms` }}
          className={cx("animate-rise min-w-0 rounded-xl bg-gradient-to-b p-2.5 text-center ring-1 ring-inset", FIELD_STYLE[(i + (c.seconds ? 5 : 0)) % 6])}>
          <div className="truncate font-mono text-[17px] font-bold">{x.f.text}</div>
          <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider opacity-80">{x.name}</div>
          <div className="mt-1 truncate text-[11.5px] text-muted" title={summary(x.f, x.unit)}>{summary(x.f, x.unit)}</div>
        </div>
      ))}
    </div>
  );
}

function CronExplainer({ input }: ToolProps) {
  const [expr, setExpr] = useState(() => (input && detectCron(input) ? input.trim() : "*/15 9-17 * * 1-5"));
  useRecord(expr);
  const [zone, setZone] = useStored<Zone>("cron-zone", "pp");
  const now = useNow(30_000);
  const tz = zoneOf(zone);

  const r = useMemo(() => {
    try {
      const c = parseCron(expr);
      return { c, text: describeCron(c), error: null as string | null };
    } catch (e) { return { c: null, text: "", error: (e as Error).message }; }
  }, [expr]);

  const runs = useMemo(() => (r.c ? nextRuns(r.c, now, 10, tz) : []), [r.c, now, tz]);
  const zoneLabel = zone === "pp" ? "Phnom Penh" : zone === "utc" ? "UTC" : localZone();
  const runsText = runs.map((t) => `${formatWall(t, tz, false)} ${formatOffset(offsetMinutes(t, tz))}`).join("\n");

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
      <Stack>
        <Pane title="Cron expression">
          <Field label="Expression" htmlFor="cron-in" hint="5 fields: minute hour day month weekday. Add a 6th at the start for seconds. Macros like @daily work too.">
            <TextInput id="cron-in" mono value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="*/15 9-17 * * 1-5"
              className="h-14 text-center text-[22px] font-bold tracking-wider" />
          </Field>
          <Chips label="Examples:" items={EXAMPLES} onPick={setExpr} />
          {r.error ? <Status kind="err">{r.error}</Status> : r.c && (
            <>
              <Fields c={r.c} />
              <div key={r.text} className="animate-pop relative overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-fuchsia-50 p-5 dark:border-indigo-500/30 dark:from-indigo-500/10 dark:to-fuchsia-500/10">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">In plain English</p>
                <p className="mt-1.5 text-[clamp(18px,2.2vw,22px)] font-bold leading-snug tracking-tight">{r.text}</p>
                {r.c.macro && <p className="mt-2 text-[13px] text-muted"><code className="font-mono">{r.c.macro}</code> is short for <code className="font-mono">{r.c.expanded}</code>.</p>}
              </div>
            </>
          )}
        </Pane>

        <Pane title="Syntax">
          <div className="grid gap-2 text-[13.5px] sm:grid-cols-2">
            {[
              ["*", "every value"], [",", "list: 1,15"], ["-", "range: 9-17"], ["/", "step: */15, 5/10"],
              ["JAN–DEC", "month names"], ["SUN–SAT", "weekday names (0 or 7 = Sunday)"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center gap-3 rounded-xl bg-sunk px-3 py-2">
                <code className="min-w-16 font-mono font-bold text-indigo-600 dark:text-indigo-300">{k}</code>
                <span className="text-muted">{v}</span>
              </div>
            ))}
          </div>
          <Note>When both day of month and weekday are set, the job runs when <b>either</b> matches, as in Linux cron. Quartz-only <code>L</code>, <code>W</code> and <code>#</code> are not supported.</Note>
        </Pane>
      </Stack>

      <Pane title="Next 10 runs" actions={<CopyButton text={runsText} label="Copy" variant="secondary" size="sm" />}>
        <Segmented size="sm" value={zone} onChange={setZone} options={[{ value: "pp", label: "Phnom Penh" }, { value: "utc", label: "UTC" }, { value: "local", label: "This device" }]} />
        {!r.c ? <Status>Fix the expression to see run times.</Status> : !runs.length ? <Status kind="warn">This schedule never runs in the next 5 years (for example 31 February).</Status> : (
          <ol className="relative ml-2 border-l-2 border-dashed border-line pl-5">
            {runs.map((t, i) => {
              const w = wallTime(t, tz);
              return (
                <li key={t} style={{ animationDelay: `${i * 40}ms` }} className="animate-rise relative pb-3 last:pb-0">
                  <span className={cx("absolute -left-[29px] top-2.5 size-3.5 rounded-full ring-4 ring-surface",
                    i === 0 ? "bg-gradient-to-br from-indigo-500 to-fuchsia-500" : "bg-line-strong")} />
                  <div className={cx("flex items-center justify-between gap-3 rounded-xl px-3 py-2", i === 0 && "bg-indigo-50 dark:bg-indigo-500/10")}>
                    <span className="min-w-0">
                      <b className="block font-mono text-[14px] tabular-nums">{formatWall(t, tz, false).slice(0, 16)}{r.c?.seconds ? formatWall(t, tz, false).slice(16) : ""}</b>
                      <small className="text-[12.5px] text-muted">{w.weekday}</small>
                    </span>
                    <span className={cx("shrink-0 text-[12.5px] font-semibold", i === 0 ? "text-indigo-600 dark:text-indigo-300" : "text-faint")}>{relativeTime(t, now)}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <Note>Times in {zoneLabel} ({formatOffset(offsetMinutes(now, tz))}). The list refreshes every 30 seconds.</Note>
      </Pane>
    </div>
  );
}

export const cronExplainer: ToolDef = {
  id: "cron",
  cat: "time",
  name: "Cron explainer",
  desc: "Read a cron expression in plain English and see its next run times in Phnom Penh, UTC or your zone.",
  keywords: "cron crontab schedule job expression explain parse next run quartz spring scheduler every minute hour",
  icon: CalendarClock,
  sample: { label: "Cron", text: "0 9 * * 1-5" },
  detect: detectCron,
  component: CronExplainer,
};
