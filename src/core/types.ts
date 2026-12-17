import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";

export type CatId = "data" | "encoding" | "security" | "khqr" | "time" | "web";

export interface Detection {
  /** 0..1. Use 0.9+ only when the text can only be this format (e.g. a valid JWT). */
  score: number;
  /** Short sentence shown under the tool name, e.g. "JWT signed with HS256". */
  note: string;
}

export interface ToolProps {
  /** Text the user pasted on the home page before opening this tool, or null. */
  input: string | null;
}

export interface ToolDef {
  /** Used in the URL: index.html#json-formatter */
  id: string;
  cat: CatId;
  name: string;
  /** One short sentence. */
  desc: string;
  /** Extra words for search. */
  keywords: string;
  icon: LucideIcon;
  /** Optional "Try an example" button on the home page. Must pass this tool's own detect(). */
  sample?: { label: string; text: string };
  /** Optional: claim pasted text on the home page. Must never throw (it is wrapped anyway). */
  detect?: (text: string) => Detection | null;
  component: ComponentType<ToolProps>;
}
