import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, Star } from "lucide-react";
import { useApp } from "../core/app";
import { catById } from "../core/cats";
import { TOOLS, toolById } from "../core/registry";
import { ToolIcon } from "../components/ToolIcon";
import { cx } from "../components/ui";

class ToolBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info); }
  render() {
    if (this.state.error) {
      return (
        <div data-tool-error className="rounded-2xl border border-red-200 bg-red-50 p-5 font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          This tool failed to load: {this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

export function ToolPage({ id }: { id: string }) {
  const { goHome, isPinned, togglePin, takeInput, openTool } = useApp();
  const [input] = useState(takeInput);
  const tool = toolById[id];
  const cat = catById[tool.cat];
  const pinned = isPinned(id);
  const related = TOOLS.filter((t) => t.cat === tool.cat && t.id !== id);
  const Body = tool.component;

  return (
    <div className="animate-rise mx-auto max-w-7xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13.5px] text-muted">
        <a href="#" onClick={(e) => { e.preventDefault(); goHome(); }} className="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:text-ink">
          <ArrowLeft className="size-4" />All tools
        </a>
        <ChevronRight className="size-3.5 text-faint" />
        <a href="#" onClick={(e) => { e.preventDefault(); goHome(tool.cat); }} className="rounded-md px-1 py-0.5 hover:text-ink">{cat.name}</a>
      </nav>

      <div className="mb-7 mt-5 flex flex-wrap items-center gap-5">
        <ToolIcon tool={tool} size="lg" />
        <div className="min-w-[220px] flex-1">
          <h1 className="text-[clamp(26px,3.2vw,36px)] font-extrabold tracking-[-0.035em]">{tool.name}</h1>
          <p className="mt-1 text-[15.5px] text-muted">{tool.desc}</p>
        </div>
        <button type="button" aria-pressed={pinned} onClick={() => togglePin(id)}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-[14px] font-semibold shadow-sm transition hover:border-line-strong hover:bg-sunk">
          <Star className={cx("size-4", pinned ? "fill-amber-400 text-amber-400" : "text-muted")} />
          {pinned ? "Pinned" : "Pin"}
        </button>
      </div>

      <ToolBoundary>
        <Body input={input} />
      </ToolBoundary>

      {related.length > 0 && (
        <div className="mt-14 border-t border-line pt-8">
          <h2 className="mb-4 text-[13px] font-semibold uppercase tracking-wider text-faint">More in {cat.name}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
            {related.map((t) => (
              <a key={t.id} href={"#" + t.id} onClick={(e) => { e.preventDefault(); openTool(t.id); }}
                className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-3 transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg hover:shadow-slate-900/[.06]">
                <ToolIcon tool={t} size="sm" />
                <span className="min-w-0 flex-1"><b className="block truncate text-[14px] font-semibold">{t.name}</b><small className="block truncate text-[12.5px] text-muted">{t.desc}</small></span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
