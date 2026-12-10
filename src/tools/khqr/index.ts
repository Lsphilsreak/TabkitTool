import type { ToolDef } from "../../core/types";
import { khqrDecoder } from "./KhqrDecoder";
import { khqrBuilder } from "./KhqrBuilder";

/** Tools in the "khqr" category, in display order. */
export const tools: ToolDef[] = [khqrDecoder, khqrBuilder];
