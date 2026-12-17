import type { ToolDef } from "../../core/types";
import { colorConverter } from "./ColorConverter";
import { qrGenerator } from "./QrGenerator";

/** Tools in the "web" category, in display order. */
export const tools: ToolDef[] = [colorConverter, qrGenerator];
