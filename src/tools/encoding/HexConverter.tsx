import { useMemo, useState } from "react";
import { ArrowUp, Binary } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Button, Checkbox, CodeArea, CopyButton, Field, Figs, LinkButton, Note, Pane, Row, Select, Stack, Status, TextInput, cx } from "../../components/ui";
import { formatBytes, plural, utf8Decode, utf8Encode } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { decodeB64, encodeB64, printableRatio, tryUtf8 } from "./b64";
import {
  bitLength, formatBigInt, formatBinary, formatDecimal, formatHex, formatLiteral, LANGS, parseBigInt, parseBinary, parseDecimal, parseHex, parseLiteral, twosComplement,
  type Base, type HexSep, type Lang,
} from "./hex";
import { clip } from "./shared";
import { detectHex, hexDigits, SAMPLE_HEX } from "./detect";

const SAMPLE_TEXT = "Hello, សួស្តី";

type FieldId = "text" | "hex" | "b64" | "bin" | "dec" | "lit";
interface Opts { sep: HexSep; upper: boolean; signed: boolean; lang: Lang; urlSafe: boolean }
const DEFAULT_OPTS: Opts = { sep: "space", upper: false, signed: false, lang: "java", urlSafe: false };

const FIELDS: { id: FieldId; label: string; placeholder: string }[] = [
  { id: "text", label: "Text (UTF-8)", placeholder: "Hello" },
  { id: "hex", label: "Hex", placeholder: "48 65 6c 6c 6f" },
  { id: "b64", label: "Base64", placeholder: "SGVsbG8=" },
  { id: "bin", label: "Binary", placeholder: "01001000 01100101" },
  { id: "dec", label: "Decimal bytes", placeholder: "[72, 101, 108, 108, 111]" },
  { id: "lit", label: "Code literal", placeholder: "byte[] data = { 0x48, 0x65 };" },
];

function format(id: FieldId, b: Uint8Array, o: Opts): string {
  switch (id) {
    case "text": return utf8Decode(b);
    case "hex": return formatHex(b, o.sep, o.upper);
    case "b64": return encodeB64(b, { urlSafe: o.urlSafe, noPad: o.urlSafe });
    case "bin": return formatBinary(b);
    case "dec": return formatDecimal(b, o.signed);
    case "lit": return formatLiteral(b, o.lang, o.upper);
  }
}

function parse(id: FieldId, s: string): Uint8Array {
  switch (id) {
    case "text": return utf8Encode(s);
    case "hex": return parseHex(s);
    case "b64": return s.trim() ? decodeB64(s).bytes : new Uint8Array(0);
    case "bin": return parseBinary(s);
    case "dec": return parseDecimal(s);
    case "lit": return parseLiteral(s);
  }
}

function HexConverter({ input }: ToolProps) {
  const [opts, setOpts] = useStored<Opts>("hex-opts", DEFAULT_OPTS);
  const o = { ...DEFAULT_OPTS, ...opts };
  const [st, setSt] = useState(() => {
    const src = (input && hexDigits(input) ? "hex" : "text") as FieldId;
    const raw = input && src === "hex" ? input.trim() : input ?? SAMPLE_TEXT;
    let bytes: Uint8Array;
    try { bytes = parse(src, raw); } catch { bytes = new Uint8Array(0); }
    return { src, raw, bytes, error: null as string | null };
  });
  useRecord(st.raw, { skip: st.src !== "hex" && st.src !== "text" }); // only fields that reopen cleanly

  const edit = (id: FieldId, v: string) => {
    try { setSt({ src: id, raw: v, bytes: parse(id, v), error: null }); } catch (e) { setSt({ ...st, src: id, raw: v, error: (e as Error).message }); }
  };
  const setOpt = <K extends keyof Opts>(k: K, v: Opts[K]) => {
    const next = { ...o, [k]: v };
    setOpts(next);
    if (!st.error && st.src !== "text") setSt({ ...st, raw: format(st.src, st.bytes, next) });
  };

  const values = useMemo(() => {
    const out = {} as Record<FieldId, { text: string; clipped: boolean }>;
    for (const f of FIELDS) out[f.id] = f.id === st.src ? { text: st.raw, clipped: false } : clip(format(f.id, st.bytes, o));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st, o.sep, o.upper, o.signed, o.lang, o.urlSafe]);

  const utf8 = useMemo(() => tryUtf8(st.bytes), [st.bytes]);
  const full = (id: FieldId) => () => (id === st.src ? st.raw : format(id, st.bytes, o));

  return (
    <Stack>
      <Pane title="Bytes" actions={<LinkButton onClick={() => edit("text", "")}>Clear all</LinkButton>}>
        <Row className="gap-y-3">
          <label className="inline-flex items-center gap-2 text-[14px]">Hex separator
            <Select value={o.sep} onChange={(e) => setOpt("sep", e.target.value as HexSep)} aria-label="Hex separator">
              <option value="none">None</option>
              <option value="space">Space</option>
              <option value="colon">Colon</option>
            </Select>
          </label>
          <label className="inline-flex items-center gap-2 text-[14px]">Literal
            <Select value={o.lang} onChange={(e) => setOpt("lang", e.target.value as Lang)} aria-label="Code literal language">
              {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </Select>
          </label>
          <Checkbox checked={o.upper} onChange={(v) => setOpt("upper", v)} label="Upper-case hex" />
          <Checkbox checked={o.signed} onChange={(v) => setOpt("signed", v)} label="Signed bytes (Java)" />
          <Checkbox checked={o.urlSafe} onChange={(v) => setOpt("urlSafe", v)} label="URL-safe Base64" />
        </Row>
        <div className="grid gap-x-5 gap-y-4 lg:grid-cols-2">
          {FIELDS.map((f) => {
            const active = st.src === f.id;
            const v = values[f.id];
            return (
              <div key={f.id} className="flex flex-col gap-1.5">
                <Field htmlFor={"hex-" + f.id}
                  label={<span className="inline-flex items-center gap-2">{f.label}{active && <Badge kind="brand">Input</Badge>}</span>}
                  action={<CopyButton size="sm" variant="secondary" text={full(f.id)} />}>
                  <CodeArea id={"hex-" + f.id} size="sm" rows={f.id === "lit" ? 4 : 3} value={v.text} readOnly={v.clipped} wrap={f.id === "lit" ? "off" : undefined}
                    className={cx(active && "border-indigo-400 dark:border-indigo-500/60", !active && st.error && "opacity-60")}
                    placeholder={f.placeholder} onChange={(e) => edit(f.id, e.target.value)} />
                </Field>
                {active && st.error ? <Status kind="err">{st.error} The other fields show the last valid value.</Status>
                  : f.id === "text" && !active && utf8 === null && st.bytes.length > 0 ? <Status kind="warn">These bytes are not valid UTF-8; invalid parts show as �.</Status>
                  : f.id === "text" && utf8 && printableRatio(utf8) < 0.9 ? <Status kind="warn">Contains control characters.</Status>
                  : null}
              </div>
            );
          })}
        </div>
        <Figs items={[
          { label: "Bytes", value: st.bytes.length.toLocaleString("en-US") },
          { label: "Bits", value: (st.bytes.length * 8).toLocaleString("en-US") },
          { label: "Size", value: formatBytes(st.bytes.length) },
          { label: "UTF-8 text", value: st.bytes.length === 0 ? "–" : utf8 === null ? "No" : "Yes" },
        ]} />
        <Note>Type in any field: it becomes the input and the others follow. Hex input accepts spaces, colons, dashes, <code>0x</code> and <code>\x</code>. Decimal bytes accept signed values like Java's <code>byte</code> (-61 = 195). Code literals in C, Java, Kotlin, C#, JavaScript and Python can be pasted back in.</Note>
      </Pane>

      <NumberBase onBytes={(hex) => edit("hex", hex)} />
    </Stack>
  );
}

const BASES: { base: Base; label: string; placeholder: string }[] = [
  { base: 10, label: "Decimal", placeholder: "255" },
  { base: 16, label: "Hex", placeholder: "ff" },
  { base: 2, label: "Binary", placeholder: "11111111" },
  { base: 8, label: "Octal", placeholder: "377" },
];

function NumberBase({ onBytes }: { onBytes: (hex: string) => void }) {
  const [nb, setNb] = useState({ src: 10 as Base, raw: "3735928559", value: 3735928559n as bigint | null, error: null as string | null });
  const [upper, setUpper] = useStored("num-upper", true);
  const [group, setGroup] = useStored("num-group", false);

  const edit = (base: Base, raw: string) => {
    if (!raw.trim()) { setNb({ src: base, raw, value: null, error: null }); return; }
    try { setNb({ src: base, raw, value: parseBigInt(raw, base), error: null }); } catch (e) { setNb({ ...nb, src: base, raw, error: (e as Error).message }); }
  };
  const shown = (base: Base) => (nb.src === base ? nb.raw : nb.value === null ? "" : formatBigInt(nb.value, base, { upper, group }));
  const v = nb.value;

  const widths = useMemo(() => (v === null ? [] : [8, 16, 32, 64].map((bits) => ({ bits, tc: twosComplement(v, bits) }))), [v]);
  const beHex = v !== null && v >= 0n ? (() => { const h = v.toString(16); return h.length % 2 ? "0" + h : h; })() : null;

  return (
    <Pane title="Number base" actions={<>
      <Checkbox checked={upper} onChange={setUpper} label="Upper-case hex" />
      <Checkbox checked={group} onChange={setGroup} label="Group digits" />
    </>}>
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        {BASES.map((b) => (
          <Field key={b.base} htmlFor={"num-" + b.base}
            label={<span className="inline-flex items-center gap-2">{b.label}{nb.src === b.base && <Badge kind="brand">Input</Badge>}</span>}
            action={<CopyButton size="sm" variant="secondary" text={shown(b.base).replace(/[ ,]/g, "")} />}>
            <TextInput id={"num-" + b.base} mono value={shown(b.base)} placeholder={b.placeholder}
              className={cx(nb.src === b.base && "border-indigo-400 dark:border-indigo-500/60", nb.src !== b.base && nb.error && "opacity-60")}
              onChange={(e) => edit(b.base, e.target.value)} />
          </Field>
        ))}
      </div>
      {nb.error ? <Status kind="err">{nb.error}</Status>
        : v === null ? <Status>Type a number in any base. Any size works (BigInt).</Status>
        : <Status kind="ok">{plural(bitLength(v), "bit")} needed{v < 0n ? " (plus a sign)" : ""}.</Status>}
      {v !== null && !nb.error && (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-line bg-sunk text-left text-[12px] font-semibold text-muted">
                <th className="px-3.5 py-2">Width</th><th className="px-3.5 py-2">As signed</th><th className="px-3.5 py-2">As unsigned</th><th className="px-3.5 py-2">Hex</th>
              </tr>
            </thead>
            <tbody>
              {widths.map(({ bits, tc }) => (
                <tr key={bits} className="border-b border-line last:border-0 even:bg-sunk/60">
                  <th className="whitespace-nowrap px-3.5 py-2 text-left font-semibold text-muted">{bits}-bit <span className="font-normal text-faint">({bits === 8 ? "byte" : bits === 16 ? "short" : bits === 32 ? "int" : "long"})</span></th>
                  {tc ? <>
                    <td className="px-3.5 py-2 font-mono text-[12.5px]">{tc.signed.toString()}</td>
                    <td className="px-3.5 py-2 font-mono text-[12.5px]">{tc.unsigned.toString()}</td>
                    <td className="px-3.5 py-2 font-mono text-[12.5px]">{"0x" + formatBigInt(tc.unsigned, 16, { upper }).padStart(bits / 4, "0")}</td>
                  </> : <td colSpan={3} className="px-3.5 py-2 text-faint">Does not fit</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Row className="justify-between">
        <Note>Signed is the two's complement reading, as Java and Kotlin see an int or long with the same bits.</Note>
        {beHex && <Button size="sm" onClick={() => { onBytes(beHex); window.scrollTo({ top: 0, behavior: "smooth" }); }}><ArrowUp />Use as bytes (big-endian)</Button>}
      </Row>
    </Pane>
  );
}

export const hexConverter: ToolDef = {
  id: "hex-converter",
  cat: "encoding",
  name: "Hex converter",
  desc: "Convert bytes between text, hex, Base64, binary and code literals, and numbers between bases.",
  keywords: "hex hexadecimal binary decimal octal base64 bytes byte array java kotlin c literal number base bigint convert",
  icon: Binary,
  sample: { label: "Hex bytes", text: SAMPLE_HEX },
  detect: detectHex,
  component: HexConverter,
};
