import { Moon, Sun } from "lucide-react";
import { useApp } from "../core/app";
import { cx } from "./ui";

/**
 * Light/dark switch. The sun spins away as the moon rises in (and back), and the new theme
 * sweeps across the page from the button.
 */
export function ThemeToggle({ className, iconSize = 18 }: { className?: string; iconSize?: number }) {
  const { dark, toggleTheme } = useApp();
  const icon = "absolute transition-all duration-500 ease-[cubic-bezier(.34,1.56,.64,1)]";
  return (
    <button type="button" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        toggleTheme({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      className={cx("group relative grid place-items-center overflow-hidden transition active:scale-90", className)}>
      <Sun style={{ width: iconSize, height: iconSize }} aria-hidden="true"
        className={cx(icon, "text-amber-500", dark ? "rotate-0 scale-100 opacity-100 group-hover:rotate-45" : "-rotate-90 scale-0 opacity-0")} />
      <Moon style={{ width: iconSize, height: iconSize }} aria-hidden="true"
        className={cx(icon, "text-indigo-500 dark:text-indigo-300", dark ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100 group-hover:-rotate-12")} />
    </button>
  );
}
