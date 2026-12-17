import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { cloud, DEFAULT_SETTINGS, type CloudUser, type HistorySettings, type VaultRow } from "./cloud";
import { checkKey, createVault, entryAad, forgetKey, open, recallKey, rememberKey, seal, unlockVault, type Sealed } from "./vault";
import { store } from "./store";

/**
 * Synced, end-to-end encrypted history of tool inputs.
 *
 * off → (not configured)   signed-out → no-vault (set a passphrase) | locked (enter it) → ready
 * Entries are decrypted only in memory. Saves that fail (offline) wait in an outbox, already
 * encrypted, and are sent when the connection is back.
 */

export type Status = "off" | "loading" | "signed-out" | "no-vault" | "locked" | "ready";
export interface Entry { id: string; tool: string; text: string; at: number; device: string }
interface Payload { tool: string; text: string; device: string }

export interface HistoryState {
  status: Status;
  user: CloudUser | null;
  entries: Entry[];
  settings: HistorySettings;
  syncing: boolean;
  /** Encrypted saves waiting for a connection. */
  pending: number;
  /** Rows that wouldn't decrypt (tampered with, or from a vault that was reset elsewhere). */
  unreadable: number;
  error: string | null;
}

export const MAX_TEXT = 200_000;
export const MAX_ENTRIES = 500;
export const PRIVATE_KEY_RE = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/;

let state: HistoryState = {
  status: cloud ? "loading" : "off", user: null, entries: [], settings: DEFAULT_SETTINGS,
  syncing: false, pending: 0, unreadable: 0, error: null,
};
const listeners = new Set<() => void>();
function set(patch: Partial<HistoryState>) { state = { ...state, ...patch }; listeners.forEach((l) => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useHistory = () => useSyncExternalStore(subscribe, () => state, () => state);
/** Status only: for headers and chips that shouldn't re-render on every entry. */
export const useHistoryStatus = () => useSyncExternalStore(subscribe, () => state.status, () => state.status);
export const getHistoryState = () => state;

let key: CryptoKey | null = null;
let vault: VaultRow | null = null;
let currentUser: string | null | undefined; // undefined: not known yet
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function deviceLabel(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "this device";
  return `${browser} on ${os}`;
}

/**
 * Whether an input may be saved: only what the user typed, pasted, dropped or opened (`userMade`),
 * or text handed to the tool (pasted on the home page, reopened from history). Never samples shown
 * by an Example button or a mode switch, never huge inputs, and secrets only when allowed.
 */
export function shouldRecord(text: string, o: { initial: string; handedOver: boolean; userMade: boolean; secret: boolean }, saveSecrets: boolean): boolean {
  if (!text.trim() || text.length > MAX_TEXT) return false;
  if (!o.userMade && !(o.handedOver && text === o.initial)) return false;
  if ((o.secret || PRIVATE_KEY_RE.test(text)) && !saveSecrets) return false;
  return true;
}

/* ---------------- sign-in and vault ---------------- */

let started = false;
export async function initHistory() {
  if (!cloud || started) return;
  started = true;
  cloud.onAuth((u) => void handleUser(u));
  try { await handleUser(await cloud.getUser()); }
  catch (e) { set({ status: "signed-out", error: msg(e) }); }
  cleanAuthUrl();
  window.addEventListener("online", () => void refresh());
  let last = Date.now();
  window.addEventListener("focus", () => {
    if (state.status === "ready" && Date.now() - last > 30_000) { last = Date.now(); void refresh(); }
  });
}

/** After a sign-in redirect: show any error, and drop ?code=… from the address bar. */
function cleanAuthUrl() {
  const q = new URLSearchParams(location.search);
  const err = q.get("error_description") || q.get("error");
  if (err) set({ error: `Sign-in failed: ${err}` });
  if (q.has("code") || err) history.replaceState(null, "", location.pathname + location.hash);
}

async function handleUser(u: CloudUser | null) {
  if ((u?.id ?? null) === currentUser) return;
  currentUser = u?.id ?? null;
  key = null; vault = null;
  set({ user: u, entries: [], unreadable: 0, error: state.status === "loading" ? state.error : null });
  if (!u) { set({ status: "signed-out" }); return; }
  set({ status: "loading" });
  if (store.get("auth-return", false)) {
    store.remove("auth-return");
    if (location.hash !== "#history") location.hash = "#history";
  }
  await loadVault();
}

async function loadVault() {
  const u = state.user;
  if (!cloud || !u) return;
  try {
    vault = await cloud.getVault();
    if (!vault) { set({ status: "no-vault", error: null }); return; }
    set({ settings: { ...DEFAULT_SETTINGS, ...vault.settings }, error: null });
    const remembered = await recallKey(u.id);
    if (remembered && (await checkKey(u.id, remembered, vault))) { key = remembered; set({ status: "ready" }); await refresh(); }
    else set({ status: "locked" });
  } catch (e) {
    set({ status: "loading", error: `Couldn't reach your history: ${msg(e)}` });
  }
}

export const retry = () => loadVault();

const redirectTo = () => location.origin + location.pathname;
export async function signInEmail(email: string) {
  if (!cloud) return;
  store.set("auth-return", true);
  await cloud.signInEmail(email.trim(), redirectTo());
}
export async function signInGoogle() {
  if (!cloud) return;
  store.set("auth-return", true);
  await cloud.signInGoogle(redirectTo());
}
export async function signOut() {
  if (!cloud) return;
  if (state.user) await forgetKey(state.user.id);
  key = null;
  await cloud.signOut();
}

export async function setupVault(passphrase: string, remember: boolean) {
  const u = state.user;
  if (!cloud || !u) return;
  const created = await createVault(u.id, passphrase);
  const row: VaultRow = { ...created.params, settings: { ...DEFAULT_SETTINGS } };
  await cloud.putVault(row);
  vault = row; key = created.key;
  if (remember) await rememberKey(u.id, created.key);
  set({ status: "ready", settings: row.settings, entries: [], error: null });
  await refresh();
}

/** Throws WrongPassphrase when it doesn't match. */
export async function unlock(passphrase: string, remember: boolean) {
  const u = state.user;
  if (!u || !vault) return;
  key = await unlockVault(u.id, passphrase, vault);
  if (remember) await rememberKey(u.id, key); else await forgetKey(u.id);
  set({ status: "ready", error: null });
  await refresh();
}

export async function lock() {
  if (state.user) await forgetKey(state.user.id);
  key = null;
  set({ status: "locked", entries: [] });
}

/** Forgot the passphrase: delete every entry and the vault, then set a new passphrase. */
export async function resetVault() {
  const u = state.user;
  if (!cloud || !u) return;
  await cloud.deleteEverything();
  await forgetKey(u.id);
  store.set(OUTBOX, store.get<Out[]>(OUTBOX, []).filter((x) => x.user !== u.id));
  key = null; vault = null;
  set({ status: "no-vault", entries: [], pending: 0, unreadable: 0, settings: DEFAULT_SETTINGS });
}

/* ---------------- entries ---------------- */

const OUTBOX = "history-outbox";
type Out = { user: string; id: string } & Sealed;
const myOutbox = () => store.get<Out[]>(OUTBOX, []).filter((x) => x.user === state.user?.id);

async function push(row: { id: string } & Sealed) {
  const u = state.user;
  if (!cloud || !u) return;
  try {
    await cloud.putEntry(row);
  } catch {
    const q = store.get<Out[]>(OUTBOX, []).filter((x) => x.id !== row.id);
    q.push({ user: u.id, ...row });
    store.set(OUTBOX, q.slice(-200));
    set({ pending: myOutbox().length });
  }
}

async function flush() {
  if (!cloud || !state.user) return;
  const all = store.get<Out[]>(OUTBOX, []);
  const left: Out[] = [];
  for (const o of all) {
    if (o.user !== state.user.id) { left.push(o); continue; }
    try { await cloud.putEntry({ id: o.id, iv: o.iv, ct: o.ct }); } catch { left.push(o); }
  }
  store.set(OUTBOX, left);
  set({ pending: myOutbox().length });
}

let refreshing: Promise<void> | null = null;
export function refresh(): Promise<void> {
  refreshing ??= doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}

async function doRefresh() {
  const u = state.user;
  if (!cloud || !u || !key) return;
  set({ syncing: true });
  try {
    await flush();
    const days = state.settings.retentionDays;
    if (days) await cloud.deleteOlderThan(new Date(Date.now() - days * 86_400_000).toISOString());
    const rows = await cloud.listEntries();
    const out: Entry[] = [];
    let bad = 0;
    for (const r of rows) {
      try {
        const p = await open<Payload>(key, r, entryAad(u.id, r.id));
        out.push({ id: r.id, tool: p.tool, text: p.text, device: p.device, at: Date.parse(r.updated_at) });
      } catch { bad++; }
    }
    // Saves still waiting in the outbox stay visible.
    const waiting = new Set(myOutbox().map((o) => o.id));
    for (const e of state.entries) if (waiting.has(e.id) && !out.some((x) => x.id === e.id)) out.push(e);
    out.sort((a, b) => b.at - a.at);
    if (out.length > MAX_ENTRIES) {
      const extra = out.splice(MAX_ENTRIES);
      void cloud.deleteEntries(extra.map((e) => e.id)).catch(() => undefined);
    }
    if (state.user?.id === u.id && key) set({ entries: out, unreadable: bad, error: null });
  } catch (e) {
    set({ error: `Couldn't sync: ${msg(e)}` });
  } finally {
    set({ syncing: false });
  }
}

/** Save (or update) one input. Same tool and text as an existing entry moves that entry to the top. */
export async function record(tool: string, text: string, visitId: string | null): Promise<string | null> {
  const u = state.user;
  if (!key || !u || state.status !== "ready") return visitId;
  const dup = state.entries.find((e) => e.tool === tool && e.text === text);
  const id = dup?.id ?? visitId ?? crypto.randomUUID();
  const device = deviceLabel();
  set({ entries: [{ id, tool, text, at: Date.now(), device }, ...state.entries.filter((e) => e.id !== id)].slice(0, MAX_ENTRIES) });
  await push({ id, ...(await seal(key, { tool, text, device } satisfies Payload, entryAad(u.id, id))) });
  return id;
}

export async function removeEntry(id: string) {
  set({ entries: state.entries.filter((e) => e.id !== id) });
  store.set(OUTBOX, store.get<Out[]>(OUTBOX, []).filter((x) => x.id !== id));
  set({ pending: myOutbox().length });
  try { await cloud?.deleteEntries([id]); } catch (e) { set({ error: `Couldn't delete: ${msg(e)}` }); }
}

export async function clearEntries() {
  const ids = state.entries.map((e) => e.id);
  set({ entries: [] });
  store.set(OUTBOX, store.get<Out[]>(OUTBOX, []).filter((x) => x.user !== state.user?.id));
  set({ pending: 0 });
  try { await cloud?.deleteEntries(ids); } catch (e) { set({ error: `Couldn't delete: ${msg(e)}` }); }
}

export async function updateSettings(patch: Partial<HistorySettings>) {
  const s = { ...state.settings, ...patch };
  set({ settings: s });
  if (vault) vault.settings = s;
  try { await cloud?.putSettings(s); } catch (e) { set({ error: `Couldn't save settings: ${msg(e)}` }); }
  if ("retentionDays" in patch) void refresh();
}

/* ---------------- recording from tools ---------------- */

/**
 * Provided by the tool page: which tool is open, whether its input was handed over, and when the
 * user last typed, pasted, dropped or picked a file inside it.
 */
export interface RecordInfo { tool: string; handedOver: boolean; lastInput: RefObject<number> }
export const RecordContext = createContext<RecordInfo | null>(null);

/**
 * Call from a tool with its main input. Saves it to history 1.5 s after typing stops, updating one
 * entry per visit. `secret` marks inputs that are only saved when the user allows secrets.
 */
export function useRecord(value: string, opts: { secret?: boolean; skip?: boolean } = {}) {
  const ctx = useContext(RecordContext);
  const initial = useRef(value);
  const visit = useRef<string | null>(null);
  // 0: not saving, 1: saving (no secrets), 2: saving secrets too
  const gate = useSyncExternalStore(subscribe,
    () => (state.status === "ready" && !state.settings.paused ? (state.settings.saveSecrets ? 2 : 1) : 0), () => 0);
  const { secret = false, skip = false } = opts;
  useEffect(() => {
    if (!ctx || !gate || skip) return;
    const userMade = Date.now() - ctx.lastInput.current < 1500;
    if (!shouldRecord(value, { initial: initial.current, handedOver: ctx.handedOver, userMade, secret }, gate === 2)) return;
    const t = window.setTimeout(() => {
      void record(ctx.tool, value, visit.current).then((id) => { visit.current = id; }).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [ctx, gate, value, secret, skip]);
}
