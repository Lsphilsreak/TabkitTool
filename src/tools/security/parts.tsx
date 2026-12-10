/** Small UI pieces shared by the security tools (built only from the shared ui.tsx components). */
import { useState, type ReactNode } from "react";
import { ChevronRight, Fingerprint, LoaderCircle, ShieldCheck } from "lucide-react";
import { sha256 } from "@noble/hashes/sha2.js";
import { Badge, CopyButton, DownloadButton, Note, Output, cx } from "../../components/ui";
import { colonHex, VALIDITY_KIND, VALIDITY_LABEL, type Validity } from "./fmt";

/** A labelled read-only value with Copy and optional Download buttons. */
export function ValueBlock({ label, value, filename, hint, mono = true, className }: {
  label: ReactNode; value: string; filename?: string; hint?: ReactNode; mono?: boolean; className?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <span className="text-[13.5px] font-semibold text-ink">{label}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {filename && <DownloadButton size="sm" filename={filename} data={() => value + "\n"} mime="application/x-pem-file" />}
          <CopyButton size="sm" variant="secondary" text={value} />
        </span>
      </div>
      <Output className={cx("max-h-72!", !mono && "font-sans", className)}>{value}</Output>
      {hint && <p className="m-0 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

export function ValidityBadge({ v }: { v: Validity }) {
  return <Badge kind={VALIDITY_KIND[v]}>{VALIDITY_LABEL[v]}</Badge>;
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden="true" className={cx("size-4 animate-spin", className)} />;
}

/** "Not saved" reassurance shown next to private keys and secrets (same style as RSA encrypt). */
export function PrivacyNote({ children }: { children: ReactNode }) {
  return (
    <Note>
      <ShieldCheck className="mr-1 inline size-3.5 -translate-y-px text-emerald-600 dark:text-emerald-400" />
      {children}
    </Note>
  );
}

/** SHA-256 fingerprint of a public key (SPKI DER), shown like RSA encrypt shows it. */
export function KeyFingerprint({ spki, label = "SHA-256 fingerprint: check it matches the key owner's" }: { spki: Uint8Array; label?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-sunk px-3.5 py-2.5">
      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-muted"><Fingerprint className="size-3.5" />{label}</span>
      <code className="font-mono text-[12px] leading-relaxed break-all">{colonHex(sha256(spki))}</code>
    </div>
  );
}

/** Collapsible section with a chevron. Children render only when open. */
export function Collapsible({ title, children, defaultOpen = false, right }: { title: ReactNode; children: () => ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-line">
      <div className="flex items-center justify-between gap-2 pr-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="flex min-h-10 flex-1 items-center gap-2 rounded-xl px-3 text-left text-[13.5px] font-semibold hover:bg-sunk">
          <ChevronRight className={cx("size-4 text-muted transition", open && "rotate-90")} />
          {title}
        </button>
        {open && right}
      </div>
      {open && <div className="border-t border-line p-3">{children()}</div>}
    </div>
  );
}

/** Small heading inside a pane. */
export function SubHead({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
      <h3 className="m-0 text-[13.5px] font-semibold text-ink">{children}</h3>
      {right && <div className="flex flex-wrap items-center gap-1.5">{right}</div>}
    </div>
  );
}
