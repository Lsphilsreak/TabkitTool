/**
 * Shared building blocks for tool pages. Every tool should be built from these so the
 * whole app looks the same. See src/tools/security/RsaEncrypt.tsx for a full example.
 */
import { useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode, type SelectHTMLAttributes } from "react";
import { Check, CheckCircle2, Copy, Download, Info, TriangleAlert, Upload, XCircle } from "lucide-react";
import { copyText, download } from "../lib/browser";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------- layout ---------- */

/** Two columns on laptops, stacked on phones. Use `wide="left"` to make the first column bigger. */
export function Cols({ children, wide }: { children: ReactNode; wide?: "left" | "right" }) {
  return (
    <div className={cx("grid gap-5 items-start lg:items-stretch",
      wide === "left" ? "lg:grid-cols-[1.25fr_1fr]" : wide === "right" ? "lg:grid-cols-[1fr_1.25fr]" : "lg:grid-cols-2")}>
      {children}
    </div>
  );
}

/** Vertical stack of panes or fields. */
export function Stack({ children, gap = "gap-5" }: { children: ReactNode; gap?: string }) {
  return <div className={cx("flex flex-col min-w-0", gap)}>{children}</div>;
}

/** A white card. `title` + `actions` make the header row. */
export function Pane({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-sm shadow-slate-900/[.03] dark:shadow-none flex flex-col gap-4", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 min-h-9">
          {title && <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Label + control + optional hint. `action` sits at the right of the label row. */
export function Field({ label, hint, action, children, htmlFor }: { label: ReactNode; hint?: ReactNode; action?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2 min-h-7">
        <label htmlFor={htmlFor} className="text-[13.5px] font-semibold text-ink">{label}</label>
        {action}
      </div>
      {children}
      {hint && <p className="text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

/** A row of controls (buttons, checkboxes, selects). */
export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-2", className)}>{children}</div>;
}

/* ---------- inputs ---------- */

const focusRing = "outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15";

/** Accepts every textarea prop, including ref (React 19 passes ref as a prop). */
type AreaProps = ComponentProps<"textarea"> & { size?: "sm" | "md" | "lg" };
/** Monospace text area for code and data. Output areas: pass readOnly. */
export function CodeArea({ size = "md", className, readOnly, ...rest }: AreaProps) {
  return (
    <textarea
      spellCheck={false}
      autoComplete="off"
      autoCapitalize="off"
      readOnly={readOnly}
      {...rest}
      className={cx(
        "w-full rounded-xl border border-line px-3.5 py-3 font-mono text-[13px] leading-relaxed text-ink resize-y transition placeholder:text-faint",
        readOnly ? "bg-sunk" : "bg-surface hover:border-line-strong",
        focusRing,
        size === "sm" ? "min-h-24" : size === "lg" ? "min-h-96" : "min-h-56",
        className,
      )}
    />
  );
}

/** Read-only preformatted block (for output that should not be edited). */
export function Output({ children, className, wrap = true }: { children: ReactNode; className?: string; wrap?: boolean }) {
  return (
    <pre className={cx("m-0 min-h-20 max-h-[560px] overflow-auto rounded-xl border border-line bg-sunk px-3.5 py-3 font-mono text-[13px] leading-relaxed",
      wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre", className)}>{children}</pre>
  );
}

export function TextInput({ className, mono, ...rest }: ComponentProps<"input"> & { mono?: boolean }) {
  return (
    <input
      spellCheck={false}
      autoComplete="off"
      {...rest}
      className={cx("w-full h-11 rounded-xl border border-line bg-surface px-3.5 text-[15px] text-ink transition hover:border-line-strong placeholder:text-faint",
        mono && "font-mono text-[14px]", focusRing, className)}
    />
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cx("h-10 rounded-xl border border-line bg-surface pl-3 pr-8 text-[14px] text-ink transition hover:border-line-strong", focusRing, className)}>
      {children}
    </select>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[14px]">
      <input type="checkbox" className="size-4 accent-indigo-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Segmented control (tabs-like switch). */
export function Segmented<T extends string>({ value, onChange, options, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" className="inline-flex flex-wrap self-start gap-0.5 rounded-xl border border-line bg-sunk p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx("rounded-lg font-semibold transition",
            size === "sm" ? "px-2.5 py-1 text-[12.5px]" : "px-3.5 py-1.5 text-[13.5px]",
            value === o.value ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- buttons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" };
export function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }: BtnProps) {
  return (
    <button
      type={type}
      {...rest}
      className={cx(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/25",
        size === "sm" ? "h-8 px-3 text-[13px] rounded-lg" : "h-10 px-4 text-[14px]",
        variant === "primary" && "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400",
        variant === "secondary" && "border border-line bg-surface text-ink shadow-sm shadow-slate-900/[.03] hover:border-line-strong hover:bg-sunk",
        variant === "ghost" && "text-muted hover:bg-sunk hover:text-ink",
        variant === "danger" && "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
        className,
      )}
    />
  );
}

/** Copy button with a check mark after copying. `text` may be a function for lazy values. */
export function CopyButton({ text, label = "Copy", variant = "primary", size = "md" }: { text: string | (() => string); label?: string; variant?: BtnProps["variant"]; size?: BtnProps["size"] }) {
  const [done, setDone] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const value = typeof text === "function" ? null : text;
  return (
    <Button
      variant={variant}
      size={size}
      disabled={value === ""}
      onClick={async () => {
        const ok = await copyText(typeof text === "function" ? text() : text);
        if (ok) { setDone(true); clearTimeout(t.current); t.current = setTimeout(() => setDone(false), 1400); }
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? "Copied" : label}
    </Button>
  );
}

export function DownloadButton({ filename, data, mime, label = "Download", variant = "secondary", size = "md" }: { filename: string; data: () => BlobPart | Blob; mime?: string; label?: string; variant?: BtnProps["variant"]; size?: BtnProps["size"] }) {
  return <Button variant={variant} size={size} onClick={() => download(filename, data(), mime)}><Download />{label}</Button>;
}

/* ---------- feedback ---------- */

export type StatusKind = "ok" | "warn" | "err" | "info";
/** One-line result message under an input or output. Empty children renders an empty line (keeps layout steady). */
export function Status({ kind = "info", children }: { kind?: StatusKind; children?: ReactNode }) {
  const Icon = kind === "ok" ? CheckCircle2 : kind === "warn" ? TriangleAlert : kind === "err" ? XCircle : Info;
  if (!children) return <p className="m-0 min-h-5" />;
  return (
    <p role="status" className={cx("m-0 flex items-start gap-2 text-[13.5px] font-medium min-h-5",
      kind === "ok" && "text-emerald-700 dark:text-emerald-400",
      kind === "warn" && "text-amber-700 dark:text-amber-400",
      kind === "err" && "text-red-600 dark:text-red-400",
      kind === "info" && "text-muted")}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="m-0 text-[13.5px] leading-relaxed text-muted [&_code]:rounded [&_code]:bg-sunk [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[12px]">{children}</p>;
}

export function Badge({ kind = "neutral", children }: { kind?: "neutral" | "ok" | "warn" | "err" | "brand"; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset whitespace-nowrap",
      kind === "neutral" && "bg-sunk text-muted ring-line",
      kind === "ok" && "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20",
      kind === "warn" && "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20",
      kind === "err" && "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-400/20",
      kind === "brand" && "bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-400/20")}>
      {children}
    </span>
  );
}

/** Big numbers in small boxes: [{ label: "Key size", value: "2048 bits" }] */
export function Figs({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
      {items.map((f) => (
        <div key={f.label} className="rounded-xl border border-line bg-sunk px-3.5 py-2.5">
          <dt className="text-[12px] font-medium text-muted">{f.label}</dt>
          <dd className="m-0 mt-0.5 truncate text-lg font-bold tracking-tight tabular-nums">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two-column key/value table. Values are wrapped and selectable. */
export function KV({ rows, mono = false }: { rows: [ReactNode, ReactNode][]; mono?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full border-collapse text-[13.5px]">
        <tbody>
          {rows.map(([k, v], i) => (
            <tr key={i} className="border-b border-line last:border-0 even:bg-sunk/60">
              <th className="w-px whitespace-nowrap px-3.5 py-2.5 text-left align-top font-semibold text-muted">{k}</th>
              <td className={cx("px-3.5 py-2.5 align-top break-all", mono && "font-mono text-[12.5px]")}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Click or drop a file. */
export function Dropzone({ onFile, accept, children }: { onFile: (f: File) => void; accept?: string; children?: ReactNode }) {
  const [over, setOver] = useState(false);
  const id = useId();
  return (
    <label
      htmlFor={id}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
      className={cx("flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center text-[14px] transition",
        over ? "border-indigo-500 bg-indigo-50 text-ink dark:bg-indigo-500/10" : "border-line-strong text-muted hover:border-indigo-400 hover:bg-sunk")}
    >
      <span className="grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300"><Upload className="size-5" /></span>
      {children ?? <span><b className="text-ink">Choose a file</b> or drop it here</span>}
      <input id={id} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}

/** Small "Load example" / "Clear" style text button used next to field labels. */
export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="rounded-md px-1.5 py-0.5 text-[12.5px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10">{children}</button>;
}
