import type { ToolDef } from "../../core/types";
import { urlEncodeTool } from "./UrlEncode";
import { base64Text } from "./Base64Text";
import { base64Image } from "./Base64Image";
import { base64File } from "./Base64File";
import { hexConverter } from "./HexConverter";

/** Tools in the "encoding" category, in display order. */
export const tools: ToolDef[] = [urlEncodeTool, base64Text, base64Image, base64File, hexConverter];
