import { useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight, CloudCheck, CloudOff, Copy, Download, Eye, EyeOff, History as HistoryIcon, KeyRound, LoaderCircle, Lock,
  LockKeyhole, LogOut, Mail, MonitorSmartphone, Pause, Play, RefreshCw, Search, ShieldCheck, Trash2, TriangleAlert,
} from "lucide-react";
import { useApp } from "../core/app";
import { toolById } from "../core/registry";
import { ToolIcon } from "../components/ToolIcon";
import { Button, Checkbox, Pane, Select, Status, TextInput, cx } from "../components/ui";
import { copyText, download, toast } from "../lib/browser";
import {
  clearEntries, lock, refresh, removeEntry, resetVault, retry, setupVault, signInEmail, signInGoogle, signOut, unlock,
  updateSettings, useHistory, type Entry, type HistoryState,
} from "../lib/history";
import { passphraseScore, WrongPassphrase } from "../lib/vault";
import { plural } from "../lib/bytes";

const entries = (n: number) => (n === 1 ? "1 entry" : `${n.toLocaleString("en-US")} entries`);

const vars = (v: Record<string, string>) => v as CSSProperties;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function HistoryPage() {
  const h = useHistory();
  return (
    <div style={vars({ "--glow": "99 102 241" })}>
      <Hero h={h} />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        {h.error && h.status !== "ready" && <div className="mb-5"><Status kind="err">{h.error}</Status></div>}
        <div className="animate-rise">
          {h.status === "off" && <NotSetUp />}
          {h.status === "loading" && <Loading failed={!!h.error} />}
          {h.status === "signed-out" && <SignIn />}
          {h.status === "no-vault" && <CreatePassphrase email={h.user?.email ?? null} />}
          {h.status === "locked" && <Unlock email={h.user?.email ?? null} />}
          {h.status === "ready" && <Ready h={h} />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- header band ---------------- */

function Hero({ h }: { h: HistoryState }) {
  const signedIn = !!h.user;
  return (
    <section className="tool-hero relative isolate overflow-clip border-b border-line">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-32 size-[420px] rounded-full bg-indigo-500/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 top-0 size-[360px] rounded-full bg-fuchsia-500/15 blur-3xl" />
      <HistoryIcon aria-hidden="true" className="pointer-events-none absolute -right-6 -top-6 size-64 text-indigo-500/10" strokeWidth={1.2} />
      <div className="relative mx-auto max-w-5xl px-4 pb-8 pt-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-5">
          <div className="animate-rise relative">
            <span aria-hidden="true" className="animate-ping-soft absolute inset-0 rounded-[20px] bg-gradient-to-br from-indigo-500 to-fuchsia-600 sm:rounded-[26px]" />
            <span className="animate-float relative grid size-16 place-items-center rounded-[20px] bg-gradient-to-br from-indigo-500 to-fuchsia-600 text-white shadow-xl ring-1 ring-inset ring-white/25 sm:size-[76px] sm:rounded-[26px]">
              <HistoryIcon className="size-8 sm:size-9" strokeWidth={1.9} aria-hidden="true" />
            </span>
          </div>
          <div className="animate-rise min-w-[240px] flex-1" style={{ animationDelay: ".08s" }}>
            <h1 className="text-[clamp(28px,3.6vw,42px)] font-extrabold leading-[1.05] tracking-[-0.04em]">History</h1>
            <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-muted">
              Your tool inputs, end-to-end encrypted and synced across your devices.
            </p>
          </div>
          {signedIn && (
            <div className="animate-rise flex items-center gap-2" style={{ animationDelay: ".15s" }}>
              <Account user={h.user!} />
              <Button size="sm" variant="secondary" onClick={() => void signOut()} title="Sign out (also forgets the key on this device)">
                <LogOut />Sign out
              </Button>
            </div>
          )}
        </div>
        <div className="animate-rise mt-5 flex flex-wrap gap-2" style={{ animationDelay: ".2s" }}>
          <Chip icon={<LockKeyhole className="size-3.5" />}>End-to-end encrypted</Chip>
          <Chip icon={<MonitorSmartphone className="size-3.5" />}>Synced across devices</Chip>
          <Chip icon={<ShieldCheck className="size-3.5" />}>Secrets skipped by default</Chip>
        </div>
      </div>
    </section>
  );
}

function Chip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-2.5 py-1 text-[12.5px] font-medium text-muted backdrop-blur">{icon}{children}</span>;
}

function Account({ user }: { user: NonNullable<HistoryState["user"]> }) {
  const label = user.name || user.email || "Signed in";
  return (
    <span className="inline-flex max-w-[16rem] items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 shadow-sm">
      {user.avatar
        ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full" />
        : <span className="grid size-7 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-[12px] font-bold uppercase text-white">{label[0]}</span>}
      <span className="truncate text-[13px] font-semibold">{label}</span>
    </span>
  );
}

/* ---------------- states before the list ---------------- */

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8", className)}>{children}</div>;
}

function NotSetUp() {
  return (
    <Card className="mx-auto max-w-xl text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-sunk text-muted"><CloudOff className="size-7" /></span>
      <h2 className="mt-4 text-[22px] font-bold tracking-tight">Sync isn't set up on this copy</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        History needs the online version of TabkitTool with accounts turned on. Everything else here works as usual, offline.
      </p>
      <p className="mt-4 text-[13px] text-faint">Site owner: see “Accounts and synced history” in the README.</p>
    </Card>
  );
}

function Loading({ failed }: { failed: boolean }) {
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
      {failed
        ? <><CloudOff className="size-8 text-muted" /><Button variant="primary" onClick={() => void retry()}><RefreshCw />Try again</Button></>
        : <><LoaderCircle className="size-8 animate-spin text-indigo-500" /><p className="text-[15px] text-muted">Connecting to your history…</p></>}
    </Card>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"" | "email" | "google">("");
  const [sent, setSent] = useState("");
  const [err, setErr] = useState("");
  const fromFile = location.protocol === "file:";

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr("Enter a valid email address."); return; }
    setBusy("email"); setErr("");
    try { await signInEmail(email); setSent(email.trim()); } catch (x) { setErr(msg(x)); } finally { setBusy(""); }
  };
  const google = async () => {
    setBusy("google"); setErr("");
    try { await signInGoogle(); } catch (x) { setErr(msg(x)); setBusy(""); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Card>
        <h2 className="text-[22px] font-bold tracking-tight">Sign in to keep your history</h2>
        <p className="mt-1.5 text-[15px] text-muted">Pick up where you left off on any computer or phone.</p>
        {fromFile && <div className="mt-4"><Status kind="warn">Sign-in needs the online version of TabkitTool. It can't return to a file opened from your disk.</Status></div>}
        {sent ? (
          <div className="mt-6 rounded-2xl border border-emerald-300/60 bg-emerald-50 p-5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <p className="flex items-center gap-2 text-[16px] font-semibold text-emerald-800 dark:text-emerald-300"><Mail className="size-5" />Check your email</p>
            <p className="mt-1.5 text-[14.5px] text-emerald-900/80 dark:text-emerald-200/80">
              We sent a sign-in link to <b>{sent}</b>. Open it in <b>this browser</b> to finish signing in.
            </p>
            <button type="button" onClick={() => setSent("")} className="mt-3 text-[13.5px] font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-300">Use a different email</button>
          </div>
        ) : (
          <>
            <button type="button" onClick={() => void google()} disabled={!!busy}
              className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-surface text-[15px] font-semibold shadow-sm transition hover:-translate-y-px hover:border-line-strong hover:shadow-md disabled:opacity-60">
              {busy === "google" ? <LoaderCircle className="size-5 animate-spin" /> : <GoogleMark />}Continue with Google
            </button>
            <div className="my-5 flex items-center gap-3 text-[12.5px] font-medium uppercase tracking-wider text-faint">
              <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
            </div>
            <form onSubmit={(e) => void sendLink(e)} className="flex flex-col gap-3">
              <label htmlFor="hist-email" className="text-[13.5px] font-semibold">Email</label>
              <TextInput id="hist-email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com"
                value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button type="submit" variant="primary" disabled={!!busy} className="h-11">
                {busy === "email" ? <LoaderCircle className="animate-spin" /> : <Mail />}Email me a sign-in link
              </Button>
            </form>
          </>
        )}
        {err && <div className="mt-4"><Status kind="err">{err}</Status></div>}
      </Card>
      <HowItWorks />
    </div>
  );
}

function HowItWorks() {
  const steps: [ReactNode, string, string][] = [
    [<Mail key="m" className="size-5" />, "Sign in", "With Google or a link sent to your email. No password to remember."],
    [<KeyRound key="k" className="size-5" />, "Set a history passphrase", "Only you know it. It turns into an encryption key inside your browser and never leaves it."],
    [<LockKeyhole key="l" className="size-5" />, "Use any tool", "What you type is saved automatically, encrypted before it leaves this browser. The server can't read it."],
  ];
  return (
    <div className="rounded-3xl border border-line bg-gradient-to-br from-indigo-50 to-fuchsia-50 p-6 dark:from-indigo-500/10 dark:to-fuchsia-500/10 sm:p-8">
      <p className="text-[12px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">How it works</p>
      <ol className="mt-4 space-y-5">
        {steps.map(([icon, title, body], i) => (
          <li key={title} className="flex gap-4">
            <span className="relative grid size-11 shrink-0 place-items-center rounded-2xl bg-surface text-indigo-600 shadow-sm ring-1 ring-line dark:text-indigo-300">
              {icon}
              <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{i + 1}</span>
            </span>
            <span><b className="block text-[15px]">{title}</b><span className="text-[14px] leading-relaxed text-muted">{body}</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-6 rounded-2xl bg-surface/70 p-4 text-[13.5px] leading-relaxed text-muted ring-1 ring-line">
        Private keys and JWTs are <b className="text-ink">not saved</b> unless you turn that on. RSA private keys and HMAC keys you type are never saved.
      </p>
    </div>
  );
}

function PassField({ id, label, value, onChange, autoFocus, autoComplete }: {
  id: string; label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; autoComplete: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13.5px] font-semibold">{label}</label>
      <div className="relative">
        <TextInput id={id} type={show ? "text" : "password"} value={value} autoFocus={autoFocus} autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)} className="pr-11" />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide passphrase" : "Show passphrase"}
          className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-sunk hover:text-ink">
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  );
}

const STRENGTH = [["Too short", "bg-red-500"], ["Weak", "bg-orange-500"], ["Okay", "bg-amber-500"], ["Good", "bg-lime-500"], ["Strong", "bg-emerald-500"]] as const;

function CreatePassphrase({ email }: { email: string | null }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const score = passphraseScore(a);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (a.length < 8) { setErr("Use at least 8 characters. A few random words work well."); return; }
    if (a !== b) { setErr("The two passphrases don't match."); return; }
    setBusy(true); setErr("");
    try { await setupVault(a, remember); toast("History is on"); } catch (x) { setErr(msg(x)); setBusy(false); }
  };
  return (
    <Card className="mx-auto max-w-xl">
      <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-600 text-white shadow-lg"><KeyRound className="size-6" /></span>
      <h2 className="mt-4 text-[22px] font-bold tracking-tight">Create your history passphrase</h2>
      <p className="mt-1.5 text-[15px] text-muted">
        {email ? <>Signed in as <b className="text-ink">{email}</b>. </> : null}This passphrase encrypts your history. You'll enter it once on each new device.
      </p>
      <form onSubmit={(e) => void submit(e)} className="mt-6 flex flex-col gap-4">
        <PassField id="pass-new" label="Passphrase" value={a} onChange={setA} autoFocus autoComplete="new-password" />
        <div aria-live="polite" className="-mt-2 flex items-center gap-3">
          <div className="flex flex-1 gap-1">
            {[0, 1, 2, 3].map((i) => <span key={i} className={cx("h-1.5 flex-1 rounded-full transition-colors", a && i < Math.max(1, score) ? STRENGTH[score][1] : "bg-sunk")} />)}
          </div>
          <span className="w-16 text-right text-[12.5px] font-medium text-muted">{a ? STRENGTH[score][0] : ""}</span>
        </div>
        <PassField id="pass-again" label="Type it again" value={b} onChange={setB} autoComplete="new-password" />
        <Checkbox checked={remember} onChange={setRemember} label="Remember on this device" />
        <div className="flex gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 p-4 text-[13.5px] leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span><b>Write it down somewhere safe.</b> If you forget it, your history can't be recovered, not even by the site owner.</span>
        </div>
        {err && <Status kind="err">{err}</Status>}
        <Button type="submit" variant="primary" disabled={busy} className="h-11">
          {busy ? <><LoaderCircle className="animate-spin" />Securing…</> : <><LockKeyhole />Turn on history</>}
        </Button>
      </form>
    </Card>
  );
}

function Unlock({ email }: { email: string | null }) {
  const [pass, setPass] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [forgot, setForgot] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pass) return;
    setBusy(true); setErr("");
    try { await unlock(pass, remember); }
    catch (x) { setErr(x instanceof WrongPassphrase ? x.message : msg(x)); setBusy(false); }
  };
  const reset = async () => {
    setBusy(true);
    try { await resetVault(); toast("History deleted. Set a new passphrase."); } catch (x) { setErr(msg(x)); setBusy(false); }
  };
  return (
    <Card className="mx-auto max-w-md">
      <span className="grid size-12 place-items-center rounded-2xl bg-slate-900 text-white shadow-lg dark:bg-white dark:text-slate-900"><Lock className="size-6" /></span>
      <h2 className="mt-4 text-[22px] font-bold tracking-tight">Unlock your history</h2>
      <p className="mt-1.5 text-[15px] text-muted">{email ? <>Signed in as <b className="text-ink">{email}</b>. </> : null}Enter your history passphrase.</p>
      <form onSubmit={(e) => void submit(e)} className="mt-6 flex flex-col gap-4">
        <PassField id="pass-unlock" label="Passphrase" value={pass} onChange={setPass} autoFocus autoComplete="current-password" />
        <Checkbox checked={remember} onChange={setRemember} label="Remember on this device" />
        {err && <Status kind="err">{err}</Status>}
        <Button type="submit" variant="primary" disabled={busy || !pass} className="h-11">
          {busy ? <><LoaderCircle className="animate-spin" />Unlocking…</> : <><KeyRound />Unlock</>}
        </Button>
      </form>
      <div className="mt-5 border-t border-line pt-4">
        {!forgot
          ? <button type="button" onClick={() => setForgot(true)} className="text-[13.5px] font-semibold text-muted hover:text-ink">Forgot your passphrase?</button>
          : (
            <div className="space-y-3">
              <p className="text-[13.5px] leading-relaxed text-muted">Without it, your saved history can't be decrypted by anyone. You can delete it and start again with a new passphrase.</p>
              <div className="flex gap-2">
                <Button variant="danger" size="sm" disabled={busy} onClick={() => void reset()}><Trash2 />Delete history and start over</Button>
                <Button variant="ghost" size="sm" onClick={() => setForgot(false)}>Cancel</Button>
              </div>
            </div>
          )}
      </div>
    </Card>
  );
}

/* ---------------- the list ---------------- */

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
function dayLabel(t: number) {
  const d = new Date(t), today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : dayFmt.format(d);
}

function Ready({ h }: { h: HistoryState }) {
  const { openTool, goHome } = useApp();
  const [q, setQ] = useState("");
  const [tool, setTool] = useState("all");
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of h.entries) m.set(e.tool, (m.get(e.tool) ?? 0) + 1);
    return [...m].filter(([id]) => toolById[id]).sort((a, b) => b[1] - a[1]);
  }, [h.entries]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return h.entries.filter((e) => toolById[e.tool] && (tool === "all" || e.tool === tool)
      && (!needle || e.text.toLowerCase().includes(needle) || toolById[e.tool].name.toLowerCase().includes(needle)));
  }, [h.entries, q, tool]);
  const groups = useMemo(() => {
    const out: [string, Entry[]][] = [];
    for (const e of shown) {
      const label = dayLabel(e.at);
      if (out.at(-1)?.[0] !== label) out.push([label, []]);
      out.at(-1)![1].push(e);
    }
    return out;
  }, [shown]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <TextInput aria-label="Search history" placeholder="Search your history" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
          </div>
          <Select aria-label="Filter by tool" value={tool} onChange={(e) => setTool(e.target.value)} className="h-11 max-w-[14rem]">
            <option value="all">All tools ({h.entries.length})</option>
            {counts.map(([id, n]) => <option key={id} value={id}>{toolById[id].name} ({n})</option>)}
          </Select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
          <SyncPill h={h} />
          <span className="flex-1" />
          <Button size="sm" variant="ghost" onClick={() => void refresh()} title="Sync now"><RefreshCw className={cx(h.syncing && "animate-spin")} />Sync</Button>
          <Button size="sm" variant="ghost" onClick={() => void updateSettings({ paused: !h.settings.paused })}>
            {h.settings.paused ? <><Play />Resume</> : <><Pause />Pause</>}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void lock()} title="Lock: you'll need your passphrase again on this device"><Lock />Lock</Button>
        </div>

        {h.settings.paused && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-[14px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <Pause className="size-4" /><span className="flex-1">History is paused. Nothing new is saved.</span>
            <Button size="sm" variant="secondary" onClick={() => void updateSettings({ paused: false })}><Play />Resume</Button>
          </div>
        )}
        {h.error && <div className="mt-4"><Status kind="err">{h.error}</Status></div>}
        {h.unreadable > 0 && <div className="mt-4"><Status kind="warn">{entries(h.unreadable)} couldn't be decrypted with this passphrase and are hidden.</Status></div>}

        {h.entries.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-line-strong p-10 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300"><HistoryIcon className="size-7" /></span>
            <h2 className="mt-4 text-[19px] font-bold">Nothing saved yet</h2>
            <p className="mx-auto mt-1.5 max-w-md text-[14.5px] text-muted">Open any tool and type or paste. Your input is saved here, encrypted, a moment after you stop typing.</p>
            <Button variant="primary" className="mt-5" onClick={() => goHome("all")}>Browse tools<ArrowRight /></Button>
          </div>
        ) : shown.length === 0 ? (
          <p className="mt-8 text-center text-[14.5px] text-muted">No entries match.</p>
        ) : (
          <div className="mt-5 space-y-6">
            {groups.map(([label, items]) => (
              <section key={label}>
                <h3 className="sticky top-16 z-[1] -mx-1 mb-2 bg-bg/90 px-1 py-1.5 text-[12px] font-semibold uppercase tracking-wider text-faint backdrop-blur">{label}</h3>
                <ul className="space-y-2.5">
                  {items.map((e) => <EntryRow key={e.id} e={e} onOpen={() => openTool(e.tool, e.text)} />)}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      <Settings h={h} />
    </div>
  );
}

function SyncPill({ h }: { h: HistoryState }) {
  if (h.syncing) return <span className="inline-flex items-center gap-1.5 rounded-full bg-sunk px-2.5 py-1 font-medium text-muted"><LoaderCircle className="size-3.5 animate-spin" />Syncing…</span>;
  if (h.pending) return <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><CloudOff className="size-3.5" />{plural(h.pending, "save")} waiting for a connection</span>;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"><CloudCheck className="size-3.5" />Synced · {entries(h.entries.length)}</span>;
}

function EntryRow({ e, onOpen }: { e: Entry; onOpen: () => void }) {
  const t = toolById[e.tool];
  const preview = e.text.length > 600 ? e.text.slice(0, 600) + "…" : e.text;
  return (
    <li className="spot group flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-sm transition hover:-translate-y-px hover:border-line-strong hover:shadow-md sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-1 gap-3">
        <ToolIcon tool={t} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-[14px]">
            <b className="font-semibold">{t.name}</b>
            <span className="text-[12.5px] text-faint">{timeFmt.format(e.at)} · {e.device}</span>
          </p>
          <pre className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-all rounded-lg bg-sunk px-2.5 py-1.5 font-mono text-[12.5px] leading-relaxed text-muted">{preview}</pre>
        </div>
      </div>
      <div className="flex shrink-0 gap-1.5 sm:flex-col sm:items-stretch">
        <Button size="sm" variant="primary" onClick={onOpen}>Open<ArrowRight /></Button>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" aria-label="Copy" title="Copy" onClick={async () => { if (await copyText(e.text)) toast("Copied"); }}><Copy /></Button>
          <Button size="sm" variant="ghost" aria-label="Delete" title="Delete" onClick={() => void removeEntry(e.id)}><Trash2 /></Button>
        </div>
      </div>
    </li>
  );
}

function Settings({ h }: { h: HistoryState }) {
  const exportFile = () => {
    const rows = h.entries.map((e) => ({ tool: toolById[e.tool]?.name ?? e.tool, savedAt: new Date(e.at).toISOString(), device: e.device, text: e.text }));
    download(`tabkittool-history-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(rows, null, 2), "application/json");
  };
  return (
    <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
      <Pane title="Settings">
        <div className="space-y-5">
          <div>
            <label htmlFor="hist-keep" className="mb-2 block text-[13.5px] font-semibold">Keep history for</label>
            <Select id="hist-keep" className="w-full" value={String(h.settings.retentionDays ?? "forever")}
              onChange={(e) => void updateSettings({ retentionDays: e.target.value === "forever" ? null : Number(e.target.value) })}>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="forever">Always (until you delete it)</option>
            </Select>
            <p className="mt-1.5 text-[12.5px] text-muted">Older entries are deleted on every device.</p>
          </div>
          <div>
            <Checkbox checked={h.settings.saveSecrets} onChange={(v) => void updateSettings({ saveSecrets: v })} label={<b className="font-semibold">Also save private keys and JWTs</b>} />
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
              Off: inputs with a private key and JWT tokens are skipped. RSA private keys, HMAC keys and generated key pairs are never saved.
            </p>
          </div>
        </div>
      </Pane>
      <Pane title="Your data">
        <div className="flex flex-col gap-2">
          <Button size="sm" onClick={exportFile} disabled={!h.entries.length}><Download />Export as JSON</Button>
          <p className="text-[12px] text-faint">The exported file isn't encrypted.</p>
          <Button size="sm" variant="danger" disabled={!h.entries.length}
            onClick={() => { if (confirm("Delete all your saved history on every device? This can't be undone.")) void clearEntries(); }}>
            <Trash2 />Delete all history
          </Button>
        </div>
      </Pane>
    </aside>
  );
}
