import { createClient, type User } from "@supabase/supabase-js";
import type { Sealed, VaultParams } from "./vault";
import { mockCloud } from "./cloud-mock";

/**
 * The account backend: sign-in plus two tables (see supabase/schema.sql). It only ever sees
 * encrypted entries; the passphrase and key stay in the browser.
 * Configured with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY at build time; without them the
 * history feature says it isn't set up. VITE_CLOUD_MOCK=1 builds a fake, in-browser backend for tests.
 */

export interface CloudUser { id: string; email: string | null; name: string | null; avatar: string | null }
export interface HistorySettings {
  /** Delete entries older than this many days; null keeps them. */
  retentionDays: number | null;
  /** Also save inputs that look like secrets: private keys, JWTs. */
  saveSecrets: boolean;
  paused: boolean;
}
export const DEFAULT_SETTINGS: HistorySettings = { retentionDays: 30, saveSecrets: false, paused: false };
export interface VaultRow extends VaultParams { settings: HistorySettings }
export interface EntryRow extends Sealed { id: string; created_at: string; updated_at: string }

export interface Cloud {
  kind: "supabase" | "mock";
  getUser(): Promise<CloudUser | null>;
  onAuth(cb: (u: CloudUser | null) => void): () => void;
  signInEmail(email: string, redirectTo: string): Promise<void>;
  signInGoogle(redirectTo: string): Promise<void>;
  signOut(): Promise<void>;
  getVault(): Promise<VaultRow | null>;
  putVault(v: VaultRow): Promise<void>;
  putSettings(s: HistorySettings): Promise<void>;
  listEntries(): Promise<EntryRow[]>;
  putEntry(e: { id: string } & Sealed): Promise<void>;
  deleteEntries(ids: string[]): Promise<void>;
  deleteOlderThan(iso: string): Promise<void>;
  /** Every entry and the vault (passphrase check). The sign-in account itself stays. */
  deleteEverything(): Promise<void>;
}

function toUser(u: User | null | undefined): CloudUser | null {
  if (!u) return null;
  const m = (u.user_metadata ?? {}) as Record<string, string | undefined>;
  return { id: u.id, email: u.email ?? null, name: m.full_name ?? m.name ?? null, avatar: m.avatar_url ?? m.picture ?? null };
}

function supabaseCloud(url: string, anonKey: string): Cloud {
  const sb = createClient(url, anonKey, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "tabkittool:auth" },
  });
  const must = <T,>(r: { data: T; error: { message: string } | null } | { data: unknown; error: { message: string } }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  const uid = async () => {
    const id = (await sb.auth.getSession()).data.session?.user.id;
    if (!id) throw new Error("You're signed out. Sign in again.");
    return id;
  };
  return {
    kind: "supabase",
    async getUser() { return toUser((await sb.auth.getSession()).data.session?.user); },
    onAuth(cb) {
      const { data } = sb.auth.onAuthStateChange((_event, session) => cb(toUser(session?.user)));
      return () => data.subscription.unsubscribe();
    },
    async signInEmail(email, redirectTo) { must(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })); },
    async signInGoogle(redirectTo) { must(await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } })); },
    async signOut() { await sb.auth.signOut(); },
    async getVault() {
      return must(await sb.from("history_vaults").select("salt,iterations,check_iv,check_ct,settings").eq("user_id", await uid()).maybeSingle()) as VaultRow | null;
    },
    async putVault(v) { must(await sb.from("history_vaults").upsert({ user_id: await uid(), ...v })); },
    async putSettings(s) { must(await sb.from("history_vaults").update({ settings: s }).eq("user_id", await uid())); },
    async listEntries() {
      return must(await sb.from("history_entries").select("id,iv,ct,created_at,updated_at")
        .eq("user_id", await uid()).order("updated_at", { ascending: false }).limit(1000)) as EntryRow[];
    },
    async putEntry(e) {
      must(await sb.from("history_entries").upsert({ user_id: await uid(), id: e.id, iv: e.iv, ct: e.ct, updated_at: new Date().toISOString() }));
    },
    async deleteEntries(ids) { if (ids.length) must(await sb.from("history_entries").delete().eq("user_id", await uid()).in("id", ids)); },
    async deleteOlderThan(iso) { must(await sb.from("history_entries").delete().eq("user_id", await uid()).lt("updated_at", iso)); },
    async deleteEverything() {
      const id = await uid();
      must(await sb.from("history_entries").delete().eq("user_id", id));
      must(await sb.from("history_vaults").delete().eq("user_id", id));
    },
  };
}

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloud: Cloud | null =
  import.meta.env.VITE_CLOUD_MOCK === "1" ? mockCloud()
  : URL_ && KEY_ && typeof window !== "undefined" ? supabaseCloud(URL_, KEY_)
  : null;
