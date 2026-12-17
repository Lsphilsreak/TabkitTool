import { History as HistoryIcon } from "lucide-react";
import { useApp } from "../core/app";
import { useHistory } from "../lib/history";
import { cx } from "./ui";

/** Header link to the History page: a clock, or your initial with a dot (green: unlocked, amber: locked). */
export function HistoryButton() {
  const { route } = useApp();
  const h = useHistory();
  if (h.status === "off") return null;
  const label = h.user ? (h.user.name || h.user.email || "?") : "";
  const dot = h.status === "ready" ? (h.settings.paused ? "bg-amber-400" : "bg-emerald-500") : h.status === "locked" || h.status === "no-vault" ? "bg-amber-400" : null;
  const title = !h.user ? "History: sign in to sync your inputs" : h.status === "ready" ? (h.settings.paused ? "History is paused" : "History is on") : "History is locked";
  return (
    <a href="#history" aria-label={title} title={title} aria-current={route === "history" ? "page" : undefined}
      className={cx("relative grid size-10 place-items-center rounded-xl transition hover:bg-sunk active:scale-90",
        route === "history" ? "bg-sunk text-ink" : "text-muted hover:text-ink")}>
      {h.user?.avatar
        ? <img src={h.user.avatar} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full ring-2 ring-surface" />
        : h.user
          ? <span className="grid size-7 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-[12px] font-bold uppercase text-white">{label[0]}</span>
          : <HistoryIcon className="size-[18px]" />}
      {dot && <span aria-hidden="true" className={cx("absolute bottom-1.5 right-1.5 size-2.5 rounded-full ring-2 ring-bg", dot)} />}
    </a>
  );
}
