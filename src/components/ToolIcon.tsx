import { catById } from "../core/cats";
import type { ToolDef } from "../core/types";
import { cx } from "./ui";

const SIZES = {
  sm: "size-7 rounded-lg [&_svg]:size-3.5",
  md: "size-11 rounded-xl [&_svg]:size-5",
  lg: "size-16 rounded-2xl [&_svg]:size-7",
};

/** Gradient tile with the tool's icon, coloured by category. */
export function ToolIcon({ tool, size = "md" }: { tool: ToolDef; size?: keyof typeof SIZES }) {
  const Icon = tool.icon;
  return (
    <span className={cx("grid shrink-0 place-items-center bg-gradient-to-br text-white shadow-md ring-1 ring-inset ring-white/20", catById[tool.cat].tile, SIZES[size])}>
      <Icon strokeWidth={2} aria-hidden="true" />
    </span>
  );
}
