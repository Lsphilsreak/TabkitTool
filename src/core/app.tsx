import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { store, useStored } from "../lib/store";
import { toolById } from "./registry";

const DEFAULT_PINS = ["json-formatter", "khqr-decoder", "rsa-encrypt", "jwt-decoder"];

interface AppState {
  /** current tool id, or "" for home */
  route: string;
  /** changes each time a tool is (re)opened; use as a React key */
  nonce: number;
  openTool: (id: string, input?: string | null) => void;
  goHome: (catId?: string) => void;
  /** text handed over from the home page for the current tool (safe to call repeatedly) */
  takeInput: () => string | null;
  pins: string[];
  isPinned: (id: string) => boolean;
  togglePin: (id: string) => void;
  recent: string[];
  dark: boolean;
  toggleTheme: () => void;
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

const readHash = () => {
  const id = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  return toolById[id] ? id : "";
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(readHash);
  const [nonce, setNonce] = useState(0);
  const pending = useRef<string | null>(null);
  const viaOpen = useRef(false);
  const [pinsRaw, setPins] = useStored<string[]>("pins", DEFAULT_PINS);
  const [recentRaw, setRecent] = useStored<string[]>("recent", []);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const scrollTarget = useRef<string | null>(null);

  useEffect(() => {
    const on = () => {
      if (!viaOpen.current) pending.current = null; // back/forward or a plain link: no handed-over text
      viaOpen.current = false;
      setRoute(readHash()); setNonce((n) => n + 1); setPaletteOpen(false);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    if (route) {
      const r = store.get<string[]>("recent", []).filter((x) => x !== route);
      setRecent([route, ...r].slice(0, 8));
      document.title = `${toolById[route].name} · TabkitTool`;
      window.scrollTo(0, 0);
    } else {
      document.title = "TabkitTool";
      const t = scrollTarget.current;
      scrollTarget.current = null;
      requestAnimationFrame(() => {
        if (t) document.getElementById(t)?.scrollIntoView({ behavior: "smooth", block: "start" });
        else window.scrollTo(0, 0);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  const openTool = useCallback((id: string, input: string | null = null) => {
    pending.current = input;
    if (readHash() === id) { setRoute(id); setNonce((n) => n + 1); }
    else { viaOpen.current = true; location.hash = id; }
  }, []);

  const goHome = useCallback((catId?: string) => {
    scrollTarget.current = catId ? "tools" : null;
    if (catId) window.dispatchEvent(new CustomEvent("dt-filter", { detail: catId }));
    if (location.hash) history.pushState(null, "", location.pathname + location.search);
    setRoute("");
  }, []);

  const takeInput = useCallback(() => pending.current, []);

  const pins = useMemo(() => pinsRaw.filter((id) => toolById[id]), [pinsRaw]);
  const recent = useMemo(() => recentRaw.filter((id) => toolById[id]), [recentRaw]);
  const isPinned = useCallback((id: string) => pins.includes(id), [pins]);
  const togglePin = useCallback((id: string) => {
    setPins(pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id]);
  }, [pins, setPins]);

  const toggleTheme = useCallback(() => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    store.set("theme", next ? "dark" : "light");
    setDark(next);
  }, []);

  const value: AppState = { route, nonce, openTool, goHome, takeInput, pins, isPinned, togglePin, recent, dark, toggleTheme, paletteOpen, setPaletteOpen };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
