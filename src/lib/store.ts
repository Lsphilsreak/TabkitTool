import { useCallback, useEffect, useState } from "react";

const PREFIX = "devtoolbox:";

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
