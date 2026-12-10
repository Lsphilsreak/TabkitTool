import type { ToolDef } from "../../core/types";
import { jsonFormatter } from "./JsonFormatter";
import { jsonConverter } from "./JsonConverter";
import { jsonPath } from "./JsonPathTool";
import { xmlFormatter } from "./XmlFormatter";
import { textCompare } from "./TextCompare";

/** Tools in the "data" category, in display order. */
export const tools: ToolDef[] = [jsonFormatter, jsonConverter, jsonPath, xmlFormatter, textCompare];
