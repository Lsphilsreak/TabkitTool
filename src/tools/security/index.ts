import type { ToolDef } from "../../core/types";
import { rsaEncrypt } from "./RsaEncrypt";
import { rsaDecrypt } from "./RsaDecrypt";
import { rsaKeygen } from "./RsaKeygen";
import { jwtDecoder } from "./JwtDecoder";
import { hashHmac } from "./HashHmac";
import { pemInspector } from "./PemInspector";

/** Tools in the "security" category, in display order. */
export const tools: ToolDef[] = [rsaEncrypt, rsaDecrypt, rsaKeygen, jwtDecoder, hashHmac, pemInspector];
