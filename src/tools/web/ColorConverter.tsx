import { useMemo, useState, type CSSProperties } from "react";
import { Check, Copy, Dices, Palette, Pipette } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Button, CopyButton, Field, Note, Pane, Row, Stack, Status, TextInput, cx } from "../../components/ui";
import { copyText, toast } from "../../lib/browser";
import { useStored } from "../../lib/store";
import { CopyTable } from "../time/parts";
import {
  contrast, detectColor, formats, hslToRgb, nearestStep, parseColor, rgbToHsl, shades, toHex, wcag, type RGBA,
} from "./color";

const SWATCHES = ["#4F46E5", "#E1232E", "#10B981", "#F59E0B", "#0EA5E9", "#D946EF", "#0F172A", "#F8FAFC"];
const CHECKER: CSSProperties = {
  backgroundImage: "linear-gradient(45deg,#cbd5e1 25%,transparent 25%),linear-gradient(-45deg,#cbd5e1 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#cbd5e1 75%),linear-gradient(-45deg,transparent 75%,#cbd5e1 75%)",
  backgroundSize: "16px 16px", backgroundPosition: "0 0,0 8px,8px -8px,-8px 0", backgroundColor: "#f1f5f9",
};

const css = (c: RGBA) => `rgb(${c.r} ${c.g} ${c.b} / ${c.a})`;

/** Parses any CSS colour, including names like "rebeccapurple", using the browser for names. */
function readColor(text: string): RGBA | null {
  const direct = parseColor(text);
  if (direct) return direct;
  const t = text.trim();
  if (!/^[a-z]+$/i.test(t)) return null;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#010203";
  ctx.fillStyle = t;
  const out = ctx.fillStyle as string;
  if (out === "#010203" && t.toLowerCase() !== "#010203") return null;
  return parseColor(out);
}

function Slider({ label, value, min, max, step = 1, onChange, track, suffix = "" }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; track: string; suffix?: string }) {
  return (
    <label className="grid grid-cols-[72px_1fr_56px] items-center gap-3 text-[13px] font-semibold">
      <span className="text-muted">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="color-range h-3 w-full cursor-pointer appearance-none rounded-full ring-1 ring-inset ring-black/10" style={{ background: track }} />
      <span className="text-right font-mono tabular-nums">{Math.round(value * 10) / 10}{suffix}</span>
    </label>
  );
}

function ContrastCard({ fg, bg, label }: { fg: RGBA; bg: RGBA; label: string }) {
  const ratio = contrast(fg, bg);
  const w = wcag(ratio);
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="p-4" style={{ background: css({ ...bg, a: 1 }), color: css(fg) }}>
        <p className="text-[22px] font-extrabold leading-tight tracking-tight">Aa Payment received</p>
        <p className="mt-1 text-[13.5px]">4.50 USD from Coffee Corner · សូមអរគុណ</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface px-3 py-2.5">
        <span className="mr-auto text-[12.5px] font-semibold text-muted">{label}</span>
        <b className="font-mono text-[15px] tabular-nums">{ratio.toFixed(2)}:1</b>
        <Badge kind={w.aa ? "ok" : w.aaLarge ? "warn" : "err"}>AA {w.aa ? "✓" : w.aaLarge ? "large only" : "✗"}</Badge>
        <Badge kind={w.aaa ? "ok" : "neutral"}>AAA {w.aaa ? "✓" : "✗"}</Badge>
      </div>
    </div>
  );
}

function ColorConverter({ input }: ToolProps) {
  const [last, setLast] = useStored<string>("color-last", "#4F46E5");
  const [text, setText] = useState(() => (input && readColor(input) ? input.trim() : last));
  useRecord(text);
  const [color, setColor] = useState<RGBA>(() => readColor(input ?? "") ?? readColor(last) ?? { r: 79, g: 70, b: 229, a: 1 });
  const [bgText, setBgText] = useState("#FFFFFF");
  const [copied, setCopied] = useState<number | null>(null);

  const error = useMemo(() => {
    if (!text.trim()) return null;
    try { return readColor(text) ? null : "Not a colour. Try #4F46E5, rgb(79 70 229), hsl(243 75% 59%), oklch(…) or a name like teal."; }
    catch (e) { return (e as Error).message; }
  }, [text]);

  const apply = (c: RGBA, t?: string) => {
    setColor(c);
    const hex = toHex(c).toUpperCase();
    setText(t ?? hex);
    setLast(hex);
  };
  const onText = (t: string) => {
    setText(t);
    try { const c = readColor(t); if (c) { setColor(c); setLast(toHex(c).toUpperCase()); } } catch { /* shown as error */ }
  };

  const f = formats(color);
  const hsl = rgbToHsl(color);
  const scale = useMemo(() => shades(color), [color]);
  const near = nearestStep(color);
  const bg = useMemo(() => { try { return readColor(bgText) ?? { r: 255, g: 255, b: 255, a: 1 }; } catch { return { r: 255, g: 255, b: 255, a: 1 }; } }, [bgText]);
  const onColorText = contrast(color, { r: 255, g: 255, b: 255, a: 1 }) >= contrast(color, { r: 0, g: 0, b: 0, a: 1 }) ? "#fff" : "#0f172a";
  const setHsl = (k: "h" | "s" | "l", v: number) => apply({ ...hslToRgb({ ...hsl, [k]: v }), a: color.a });

  const cssVars = scale.map((s) => `  --color-brand-${s.step}: ${toHex(s.color)};`).join("\n");

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_1fr]">
      <Stack>
        <Pane title="Colour">
          {/* big swatch; click to open the system colour picker */}
          <label className="group relative block h-44 cursor-pointer overflow-hidden rounded-2xl ring-1 ring-inset ring-black/10 transition hover:shadow-xl" style={CHECKER}>
            <span className="absolute inset-0 transition-colors duration-300" style={{ background: css(color) }} />
            <span className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4" style={{ color: onColorText }}>
              <span>
                <b className="block font-mono text-[28px] font-extrabold tracking-tight">{f.hex}</b>
                <small className="text-[13px] font-semibold opacity-80">{color.a < 1 ? `${Math.round(color.a * 100)}% opacity · ` : ""}closest shade {near}</small>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-1.5 text-[12.5px] font-semibold backdrop-blur transition group-hover:bg-black/25"><Pipette className="size-3.5" />Pick</span>
            </span>
            <input type="color" aria-label="Pick a colour" value={toHex(color, false)} onChange={(e) => apply({ ...parseColor(e.target.value)!, a: color.a })}
              className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </label>

          <Field label="Any colour" htmlFor="color-in" action={
            <button type="button" onClick={() => apply({ r: Math.floor(Math.random() * 256), g: Math.floor(Math.random() * 256), b: Math.floor(Math.random() * 256), a: 1 })}
              className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[12.5px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"><Dices className="size-3.5" />Random</button>
          }>
            <TextInput id="color-in" mono value={text} onChange={(e) => onText(e.target.value)} placeholder="#4F46E5, rgb(), hsl(), oklch(), 0xFF4F46E5 or a name" />
          </Field>
          {error ? <Status kind="err">{error}</Status> : <Status kind="ok">Read as {f.hex}{color.a < 1 ? ` at ${Math.round(color.a * 100)}% opacity` : ""}.</Status>}

          <div className="flex flex-wrap gap-2">
            {SWATCHES.map((s) => (
              <button key={s} type="button" title={s} aria-label={`Use ${s}`} onClick={() => apply(parseColor(s)!)}
                className={cx("size-8 rounded-full ring-2 ring-offset-2 ring-offset-surface transition hover:scale-110", f.hex === s ? "ring-indigo-500" : "ring-transparent")}
                style={{ background: s, boxShadow: "inset 0 0 0 1px rgb(0 0 0 / .1)" }} />
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-2xl bg-sunk p-4">
            <Slider label="Hue" value={hsl.h} min={0} max={360} onChange={(v) => setHsl("h", v)} suffix="°"
              track="linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" />
            <Slider label="Saturation" value={hsl.s} min={0} max={100} onChange={(v) => setHsl("s", v)} suffix="%"
              track={`linear-gradient(90deg,hsl(${hsl.h} 0% ${hsl.l}%),hsl(${hsl.h} 100% ${hsl.l}%))`} />
            <Slider label="Lightness" value={hsl.l} min={0} max={100} onChange={(v) => setHsl("l", v)} suffix="%"
              track={`linear-gradient(90deg,#000,hsl(${hsl.h} ${hsl.s}% 50%),#fff)`} />
            <Slider label="Opacity" value={Math.round(color.a * 100)} min={0} max={100} onChange={(v) => apply({ ...color, a: v / 100 })} suffix="%"
              track={`linear-gradient(90deg,transparent,${toHex(color, false)}),repeating-conic-gradient(#cbd5e1 0 25%,#f1f5f9 0 50%) 0 0/10px 10px`} />
          </div>
        </Pane>

        <Pane title="Shades" actions={<CopyButton text={`:root {\n${cssVars}\n}`} label="Copy CSS" variant="secondary" size="sm" />}>
          <div className="grid grid-cols-11 overflow-hidden rounded-2xl ring-1 ring-inset ring-black/10">
            {scale.map((s, i) => {
              const hex = toHex(s.color).toUpperCase();
              const light = contrast(s.color, { r: 255, g: 255, b: 255, a: 1 }) < 3;
              return (
                <button key={s.step} type="button" title={`${s.step}: ${hex} (click to copy, double-click to use)`}
                  onClick={async () => { if (await copyText(hex)) { setCopied(i); toast(`Copied ${hex}`); setTimeout(() => setCopied(null), 1200); } }}
                  onDoubleClick={() => apply(s.color)}
                  className="group relative flex h-24 flex-col items-center justify-end pb-2 transition hover:z-10 hover:scale-y-110"
                  style={{ background: hex, color: light ? "#0f172a" : "#fff" }}>
                  {s.step === near && <span className="absolute top-2 size-1.5 rounded-full bg-current" />}
                  <span className="hidden text-[10px] font-bold opacity-0 transition group-hover:opacity-100 sm:block">{copied === i ? <Check className="size-3" /> : <Copy className="size-3" />}</span>
                  <span className="text-[10.5px] font-bold">{s.step}</span>
                </button>
              );
            })}
          </div>
          <Note>Click a shade to copy it, double-click to use it. The dot marks the step closest to your colour. The scale keeps the hue and changes lightness in OKLCH, like design-system palettes.</Note>
        </Pane>
      </Stack>

      <Stack>
        <Pane title="Formats">
          <CopyTable label="Colour formats" rows={[
            { k: "HEX", v: f.hex, copy: f.hex },
            ...(color.a < 1 ? [{ k: "HEX + alpha", v: f.hex8, copy: f.hex8 }] : []),
            { k: "RGB", v: f.rgb, copy: f.rgb, sub: f.rgbLegacy, },
            { k: "HSL", v: f.hsl, copy: f.hsl },
            { k: "OKLCH", v: f.oklch, copy: f.oklch },
            { k: "Android", v: f.android, copy: f.android, sub: "colors.xml, #AARRGGBB" },
            { k: "Compose", v: f.compose, copy: f.compose },
            { k: "SwiftUI", v: f.swift, copy: f.swift },
          ]} />
        </Pane>

        <Pane title="Contrast">
          <div className="grid gap-3 sm:grid-cols-2">
            <ContrastCard fg={color} bg={{ r: 255, g: 255, b: 255, a: 1 }} label="On white" />
            <ContrastCard fg={color} bg={{ r: 15, g: 23, b: 42, a: 1 }} label="On dark" />
          </div>
          <Field label="Text colour on your colour" htmlFor="color-bg" hint="Checks text in this colour on top of your colour, for buttons and badges.">
            <Row className="flex-nowrap gap-x-2">
              <TextInput id="color-bg" mono value={bgText} onChange={(e) => setBgText(e.target.value)} />
              <Button size="sm" onClick={() => setBgText("#FFFFFF")}>White</Button>
              <Button size="sm" onClick={() => setBgText("#0F172A")}>Dark</Button>
            </Row>
          </Field>
          <ContrastCard fg={bg} bg={color} label="Text on your colour" />
          <Note>WCAG 2: <b>AA</b> needs 4.5:1 for normal text (3:1 for large or bold text), <b>AAA</b> needs 7:1.</Note>
        </Pane>
      </Stack>
    </div>
  );
}

export const colorConverter: ToolDef = {
  id: "color-converter",
  cat: "web",
  name: "Color converter",
  desc: "Convert colours between HEX, RGB, HSL, OKLCH, Android and Swift, check contrast and build shades.",
  keywords: "color colour hex rgb rgba hsl oklch picker contrast wcag accessibility a11y palette shades tailwind android compose swift argb convert",
  icon: Palette,
  sample: { label: "Colour", text: "#4F46E5" },
  detect: detectColor,
  component: ColorConverter,
};
