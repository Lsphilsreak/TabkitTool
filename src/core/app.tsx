import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { store, useStored } from "../lib/store";
import { reducedMotion } from "../lib/motion";
import { toolById } from "./registry";

const DEFAULT_PINS = ["json-formatter", "khqr-decoder", "rsa-encrypt", "jwt-decoder"];

interface AppState {
  /** current tool id, "history", or "" for home */
  route: string;
  /** changes each time a tool is (re)opened; use as a React key */
  nonce: number;
  openTool: (id: string, input?: string | null) => void;
  /** Go to the home page. `catId` filters the tool list and scrolls to it; `section` scrolls to that element id. */
  goHome: (catId?: string, section?: string) => void;
  /** text handed over from the home page for the current tool (safe to call repeatedly) */
  takeInput: () => string | null;
  pins: string[];
  isPinned: (id: string) => boolean;
  togglePin: (id: string) => void;
  recent: string[];
  dark: boolean;
  /** Switch light/dark. Pass the click point to sweep the new theme out from there. */
  toggleTheme: (from?: { x: number; y: number }) => void;
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

/** Pages that aren't tools. */
export const PAGES = ["history"] as const;
const readHash = () => {
  const id = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  return toolById[id] || (PAGES as readonly string[]).includes(id) ? id : "";
};
export const isToolRoute = (route: string) => Boolean(toolById[route]);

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
    if (route && !toolById[route]) {
      document.title = "History · TabkitTool";
      window.scrollTo(0, 0);
    } else if (route) {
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

  const goHome = useCallback((catId?: string, section?: string) => {
    const target = section ?? (catId ? "tools" : null);
    if (catId) window.dispatchEvent(new CustomEvent("dt-filter", { detail: catId }));
    if (!readHash()) {
      // Already home: the route does not change, so scroll here.
      if (target) document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    scrollTarget.current = target;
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

  const toggleTheme = useCallback((from?: { x: number; y: number }) => {
    const root = document.documentElement;
    const next = !root.classList.contains("dark");
    const apply = () => {
      root.classList.toggle("dark", next);
      store.set("theme", next ? "dark" : "light");
      flushSync(() => setDark(next));
    };
    const still = reducedMotion();
    if (!document.startViewTransition || still) { apply(); return; }
    // Grow a circle from the click point (or the top-right corner) that reveals the new theme.
    const x = from?.x ?? innerWidth - 40, y = from?.y ?? 32;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = document.startViewTransition(apply);
    vt.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 650, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => {});
  }, []);

  const value: AppState = { route, nonce, openTool, goHome, takeInput, pins, isPinned, togglePin, recent, dark, toggleTheme, paletteOpen, setPaletteOpen };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
