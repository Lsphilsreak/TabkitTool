import { useCallback, useEffect, useState } from "react";

const PREFIX = "tabkittool:";

// The app used to be called DevToolbox. Move its saved settings to the new name once,
// and never carry over an RSA key that an old version may have saved.
if (typeof window !== "undefined") {
  try {
    const OLD = "devtoolbox:";
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(OLD)) continue;
      const name = k.slice(OLD.length);
      const v = localStorage.getItem(k);
      if (name !== "rsa-key" && v != null && localStorage.getItem(PREFIX + name) == null) localStorage.setItem(PREFIX + name, v);
      localStorage.removeItem(k);
    }
  } catch { /* storage unavailable */ }
}

export const store = {
  get<T>(k: string, fallback: T): T {
    try {
      const v = localStorage.getItem(PREFIX + k);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(k: string, v: unknown) {
    try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); window.dispatchEvent(new CustomEvent("dt-store", { detail: k })); } catch { /* unavailable */ }
  },
  remove(k: string) {
    try { localStorage.removeItem(PREFIX + k); window.dispatchEvent(new CustomEvent("dt-store", { detail: k })); } catch { /* unavailable */ }
  },
};

/** useState backed by localStorage, kept in sync across components. Never use for secrets. */
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => store.get(key, initial));
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === key) setValue(store.get(key, initial)); };
    window.addEventListener("dt-store", on);
    return () => window.removeEventListener("dt-store", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback((v: T) => { store.set(key, v); setValue(v); }, [key]);
  return [value, set];
}
