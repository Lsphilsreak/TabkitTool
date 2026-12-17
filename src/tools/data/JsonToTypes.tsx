import { useDeferredValue, useMemo, useState } from "react";
import { FileType2 } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Field, LinkButton, Note, Pane, Row, Segmented, Select, Status, TextInput } from "../../components/ui";
import { plural } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { JsonError, parseJson, tryJsonContainer } from "./json";
import { countTypes, pascal, toKotlin, toTypeScript, type KtOptions, type TsOptions } from "./jsontypes";
import { ErrorBlock, OpenFileButton } from "./shared";

const SAMPLE = `{
  "transaction_id": "TXN-2026-001",
  "amount": 4.5,
  "currency": "USD",
  "paid": true,
  "paid_at": "2026-12-15T09:30:00+07:00",
  "merchant": { "name": "Coffee Corner", "city": "Phnom Penh", "bakong_id": "coffee@aclb" },
  "items": [
    { "sku": "LATTE", "qty": 1, "price": 3.0 },
    { "sku": "CROISSANT", "qty": 1, "price": 1.5, "note": "warm" }
  ],
  "refund": null
}`;

type Lang = "ts" | "kotlin";
interface Opts { lang: Lang; root: string; tsStyle: TsOptions["style"]; optional: boolean; exported: boolean; readonly: boolean; ktLib: KtOptions["library"] }
const DEFAULTS: Opts = { lang: "ts", root: "Payment", tsStyle: "interface", optional: true, exported: true, readonly: false, ktLib: "kotlinx" };

function JsonToTypes({ input }: ToolProps) {
  const [text, setText] = useState(() => input ?? SAMPLE);
  useRecord(text);
  const [opts, setOpts] = useStored<Opts>("json-types-opts", DEFAULTS);
  const o = { ...DEFAULTS, ...opts };
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setOpts({ ...o, [k]: v });
  const deferred = useDeferredValue(text);

  const r = useMemo(() => {
    if (!deferred.trim()) return { out: "", error: null, types: 0 };
    try {
      const value = parseJson(deferred, { lossless: true }).value;
      const root = pascal(o.root.trim() || "Root");
      const out = o.lang === "ts"
        ? toTypeScript(value, { rootName: root, style: o.tsStyle, optional: o.optional, exported: o.exported, readonly: o.readonly })
        : toKotlin(value, { rootName: root, library: o.ktLib, optional: o.optional });
      return { out, error: null, types: countTypes(value) };
    } catch (e) {
      return { out: "", error: e as Error, types: 0 };
    }
  }, [deferred, o.lang, o.root, o.tsStyle, o.optional, o.exported, o.readonly, o.ktLib]);

  const ext = o.lang === "ts" ? "ts" : "kt";

  return (
    <Cols>
      <Pane title="JSON sample" actions={<>
        <LinkButton onClick={() => setText(SAMPLE)}>Example</LinkButton>
        <LinkButton onClick={() => setText("")}>Clear</LinkButton>
        <OpenFileButton accept=".json,.txt" onText={(t) => setText(t)} />
      </>}>
        <CodeArea id="types-in" size="lg" wrap="off" value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Paste a JSON object, or an array of objects, from an API response" />
        {r.error instanceof JsonError
          ? <ErrorBlock text={deferred} error={r.error} areaId="types-in" prefix="Not valid JSON. " />
          : r.error ? <Status kind="err">{r.error.message}</Status>
          : r.out ? <Status kind="ok">{plural(r.types, "type")} generated.</Status>
          : <Status>Paste JSON on the left. Types appear on the right as you type.</Status>}
        <Note>Paste a few array items rather than one: every item is merged, so a key missing from some items becomes optional and <code>null</code> values become nullable.</Note>
      </Pane>

      <Pane title="Types" actions={<>
        <CopyButton text={r.out} label="Copy code" />
        <DownloadButton filename={`${pascal(o.root.trim() || "Root")}.${ext}`} mime="text/plain;charset=utf-8" data={() => r.out} label="Save" />
      </>}>
        <Segmented value={o.lang} onChange={(v) => set("lang", v)} options={[
          { value: "ts", label: <>TypeScript <span className="font-normal text-faint">.ts</span></> },
          { value: "kotlin", label: <>Kotlin <span className="font-normal text-faint">.kt</span></> },
        ]} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Root type name" htmlFor="types-root">
            <TextInput id="types-root" mono value={o.root} onChange={(e) => set("root", e.target.value)} placeholder="Root" />
          </Field>
          {o.lang === "ts" ? (
            <Field label="Declare as">
              <Segmented size="sm" value={o.tsStyle} onChange={(v) => set("tsStyle", v)} options={[{ value: "interface", label: "interface" }, { value: "type", label: "type" }]} />
            </Field>
          ) : (
            <Field label="JSON library" htmlFor="types-lib">
              <Select id="types-lib" value={o.ktLib} onChange={(e) => set("ktLib", e.target.value as Opts["ktLib"])}>
                <option value="kotlinx">kotlinx.serialization</option>
                <option value="gson">Gson</option>
                <option value="moshi">Moshi</option>
                <option value="none">No annotations</option>
              </Select>
            </Field>
          )}
        </div>
        <Row>
          <Checkbox checked={o.optional} onChange={(v) => set("optional", v)} label={o.lang === "ts" ? "Missing keys are optional (?)" : "Missing keys default to null"} />
          {o.lang === "ts" && <Checkbox checked={o.exported} onChange={(v) => set("exported", v)} label="export" />}
          {o.lang === "ts" && <Checkbox checked={o.readonly} onChange={(v) => set("readonly", v)} label="readonly" />}
        </Row>
        <CodeArea aria-label="Generated types" size="lg" wrap="off" readOnly value={r.out} placeholder="Generated code appears here" />
        <Row className="gap-x-2">
          {o.lang === "kotlin" && <Badge>Int / Long / Double picked from the numbers</Badge>}
          {o.lang === "kotlin" && o.ktLib !== "none" && <Badge>snake_case keys renamed to camelCase</Badge>}
          {o.lang === "ts" && <Badge>Invalid names are quoted</Badge>}
        </Row>
      </Pane>
    </Cols>
  );
}

export const jsonToTypes: ToolDef = {
  id: "json-to-types",
  cat: "data",
  name: "JSON to TypeScript & Kotlin",
  desc: "Generate TypeScript interfaces or Kotlin data classes from a JSON sample.",
  keywords: "json typescript ts interface type kotlin data class kotlinx serialization gson moshi model generate dto schema quicktype",
  icon: FileType2,
  // Low score: JSON belongs to the formatter first; this shows under "Also".
  detect: (text) => (tryJsonContainer(text) !== undefined && /^\s*[[{]/.test(text) ? { score: 0.25, note: "Make TypeScript or Kotlin types from this JSON" } : null),
  component: JsonToTypes,
};
