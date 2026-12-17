import type { Cloud, CloudUser, EntryRow, VaultRow } from "./cloud";

/**
 * A fake backend kept in localStorage, used only in test builds (VITE_CLOUD_MOCK=1) so the whole
 * sign-in → passphrase → sync flow can be exercised without a Supabase project. It stores exactly
 * what the real one would: encrypted entries and the vault row.
 */
export function mockCloud(): Cloud {
  const K = "tabkittool:mock-cloud";
  type Db = { user: CloudUser | null; vault: Record<string, VaultRow>; entries: Record<string, (EntryRow & { user: string })[]> };
  const load = (): Db => { try { return JSON.parse(localStorage.getItem(K) || "") as Db; } catch { return { user: null, vault: {}, entries: {} }; } };
  const save = (db: Db) => localStorage.setItem(K, JSON.stringify(db));
  const listeners = new Set<(u: CloudUser | null) => void>();
  const me = () => { const u = load().user; if (!u) throw new Error("You're signed out. Sign in again."); return u.id; };
  const delay = () => new Promise((r) => setTimeout(r, 60));
  const signIn = async (user: CloudUser) => { await delay(); const db = load(); db.user = user; save(db); listeners.forEach((l) => l(user)); };
  return {
    kind: "mock",
    async getUser() { return load().user; },
    onAuth(cb) { listeners.add(cb); return () => { listeners.delete(cb); }; },
    signInEmail: (email) => signIn({ id: "mock-" + email.toLowerCase(), email, name: null, avatar: null }),
    signInGoogle: () => signIn({ id: "mock-google", email: "you@gmail.com", name: "Google User", avatar: null }),
    async signOut() { const db = load(); db.user = null; save(db); listeners.forEach((l) => l(null)); },
    async getVault() { await delay(); return load().vault[me()] ?? null; },
    async putVault(v) { const db = load(); db.vault[me()] = v; save(db); },
    async putSettings(s) { const db = load(); const v = db.vault[me()]; if (v) v.settings = s; save(db); },
    async listEntries() {
      await delay();
      return [...(load().entries[me()] ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    async putEntry(e) {
      const db = load(), id = me(), list = (db.entries[id] ??= []), now = new Date().toISOString();
      const old = list.find((x) => x.id === e.id);
      if (old) Object.assign(old, { iv: e.iv, ct: e.ct, updated_at: now });
      else list.push({ ...e, user: id, created_at: now, updated_at: now });
      save(db);
    },
    async deleteEntries(ids) { const db = load(), id = me(); db.entries[id] = (db.entries[id] ?? []).filter((x) => !ids.includes(x.id)); save(db); },
    async deleteOlderThan(iso) { const db = load(), id = me(); db.entries[id] = (db.entries[id] ?? []).filter((x) => x.updated_at >= iso); save(db); },
    async deleteEverything() { const db = load(), id = me(); delete db.entries[id]; delete db.vault[id]; save(db); },
  };
}
