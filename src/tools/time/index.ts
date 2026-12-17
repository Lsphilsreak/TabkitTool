import type { ToolDef } from "../../core/types";
import { unixTimestamp } from "./UnixTimestamp";
import { uuidGenerator } from "./UuidGenerator";
import { cronExplainer } from "./CronExplainer";

/** Tools in the "time" category, in display order. */
export const tools: ToolDef[] = [unixTimestamp, cronExplainer, uuidGenerator];
