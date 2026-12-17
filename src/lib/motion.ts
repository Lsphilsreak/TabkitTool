import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { store, useStored } from "./store";

/**
 * Animations: "auto" follows the system's reduce-motion setting; "on" and "off" override it.
 * Windows turns reduce-motion on whenever "Animation effects" is off, which many work PCs,
 * Remote Desktop sessions and VMs have by default, so people can turn motion back on here.
 * <html> gets `motion-on` / `motion-off` (set early in index.html too); the CSS keys off them.
 */
export type MotionPref = "auto" | "on" | "off";
const MQ = "(prefers-reduced-motion: reduce)";
export const systemReducesMotion = () => typeof matchMedia === "function" && matchMedia(MQ).matches;
export const reducedMotion = () => {
  const p = store.get<MotionPref>("motion", "auto");
  return p === "off" || (p === "auto" && systemReducesMotion());
};

export function useMotion() {
  const [pref, setPref] = useStored<MotionPref>("motion", "auto");
  const [systemReduces, setSystemReduces] = useState(systemReducesMotion);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia(MQ), on = () => setSystemReduces(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const set = useCallback((p: MotionPref) => {
    const c = document.documentElement.classList;
    c.toggle("motion-on", p === "on"); c.toggle("motion-off", p === "off");
    setPref(p);
  }, [setPref]);
  return { pref, set, systemReduces, reduced: pref === "off" || (pref === "auto" && systemReduces) };
}

/**
 * Drives every parallax layer inside `root`, one animation frame per scroll or pointer move.
 * - `[data-parallax]` elements get `--p`: their position through the viewport, -1 (entering from
 *   below) to 1 (leaving at the top). CSS turns it into movement, e.g. translateY(calc(var(--p) * 60px)).
 * - `root` gets `--mx` / `--my`: the pointer position, -1..1 from the window centre.
 */
export function useParallax(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  const { reduced } = useMotion();
  useEffect(() => {
    const el = root.current;
    if (!el || reduced) return;
    let frame = 0;
    let mx = 0, my = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      el.querySelectorAll<HTMLElement>("[data-parallax]").forEach((n) => {
        const r = n.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 2) return;
        const p = ((vh / 2) - (r.top + r.height / 2)) / ((vh + r.height) / 2);
        n.style.setProperty("--p", Math.max(-1.2, Math.min(1.2, p)).toFixed(4));
      });
      el.style.setProperty("--mx", mx.toFixed(4));
      el.style.setProperty("--my", my.toFixed(4));
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(update); };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mx = (e.clientX / window.innerWidth) * 2 - 1;
      my = (e.clientY / window.innerHeight) * 2 - 1;
      queue();
    };
    update();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      window.removeEventListener("pointermove", onMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reduced]);
}

/**
 * Adds `is-in` to every `.reveal` element inside `root` the first time it scrolls into view.
 * Re-scans when `deps` change, so newly rendered elements animate too.
 */
export function useReveal(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  const { reduced } = useMotion();
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = el.querySelectorAll<HTMLElement>(".reveal:not(.is-in)");
    if (reduced || typeof IntersectionObserver !== "function") {
      items.forEach((n) => n.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach((n) => io.observe(n));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reduced]);
}

/** Counts from 0 up to `to` once the element is on screen. */
export function useCountUp(to: number, ms = 1200) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(() => (reducedMotion() ? to : 0));
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver !== "function") { setN(to); return; }
    let frame = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
        if (k < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(frame); };
  }, [to, ms]);
  return [ref, n] as const;
}
