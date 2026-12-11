# TabkitTool

Offline developer tools in one tab: JSON, XML, YAML/CSV, Base64, URLs, hex, RSA,
JWT, hashes, PEM keys and certificates, KHQR, Unix timestamps and UUIDs.

Paste anything into the box on the home page and it suggests the matching tool, or type
to search. Everything runs in the browser. Nothing you paste is uploaded, and the built
site loads nothing from the internet (fonts included), so it works fully offline.

Built with **React 19 + TypeScript + Vite + Tailwind CSS v4**.

## Use it

The build is one self-contained file: **`dist/index.html`**. Double-click it, or put it on
any static web server. No server code is needed.

Some tools (RSA key generator, JWT signature check) use the browser's Web Crypto API.
It works from `file://` and `http://localhost`; on any other host serve the site over HTTPS.

Shortcuts: `⌘K` / `Ctrl+K` or `/` opens search. On the home page `Enter` opens the
suggested tool (`⌘/Ctrl+Enter` for multi-line text).

## Develop

Needs Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173 with hot reload
npm test           # unit tests (Vitest)
npm run build      # type-check, then build dist/index.html
npm run smoke      # open every tool in headless Chrome and report errors (after build)
```

`npm run smoke -- --shots out/` also saves a screenshot of every page (`--dark` for dark mode).

## Tools

| Category | Tools |
|---|---|
| Data & text | JSON formatter, JSON converter (JSON / YAML / XML / CSV), JSONPath query, XML formatter, Text compare |
| Encoding | URL encode & parse, Base64 encode & decode, Base64 to image, Base64 file, Hex converter |
| Security | RSA encrypt, RSA decrypt, RSA key generator, JWT decoder, Hash & HMAC, PEM & cert inspector |
| KHQR | KHQR decoder, KHQR builder |
| Time & IDs | Unix timestamp, UUID generator |

**RSA encrypt** gives the same result format as this Kotlin code:
`Cipher.getInstance("RSA/ECB/PKCS1Padding")` with an `X509EncodedKeySpec` public key,
UTF-8 input and Base64 output. The output differs on every run because of random padding;
that is normal, and any of them decrypts. **RSA decrypt** is the reverse with a
`PKCS8EncodedKeySpec` private key. Both are tested against Node's OpenSSL.

## Project layout

```
index.html                 page shell (Vite entry)
src/main.tsx, App.tsx      app root: header, routes, footer, palette, toasts
src/core/                  tool types, categories, registry + paste detection, app state (routing, pins, theme)
src/components/ui.tsx      shared building blocks for tool pages (Pane, Field, CodeArea, Button, Status, ...)
src/pages/                 Home (search/paste box + tool grid) and ToolPage
src/lib/                   bytes/Base64/hex, ASN.1 + PEM, RSA, clipboard/download, localStorage
src/tools/<category>/      one folder per category; index.ts lists its tools in display order
scripts/smoke.mjs          headless Chrome check of every page
legacy-v1/                 the previous plain-JavaScript version, kept for reference
```

## Adding a tool

1. Create `src/tools/<category>/MyTool.tsx`. Copy the structure of
   `src/tools/security/RsaEncrypt.tsx`, the reference example:

```tsx
import { useMemo, useState } from "react";
import { Braces } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { CodeArea, Cols, CopyButton, Field, Pane } from "../../components/ui";

function MyTool({ input }: ToolProps) {          // input = text pasted on the home page, or null
  const [text, setText] = useState(input ?? "example");
  const out = useMemo(() => text.toUpperCase(), [text]);
  return (
    <Cols>
      <Pane title="Input"><Field label="Text" htmlFor="my-in"><CodeArea id="my-in" value={text} onChange={(e) => setText(e.target.value)} /></Field></Pane>
      <Pane title="Result" actions={<CopyButton text={out} />}><CodeArea readOnly value={out} /></Pane>
    </Cols>
  );
}

export const myTool: ToolDef = {
  id: "my-tool",                       // URL: index.html#my-tool
  cat: "data",                         // data | encoding | security | khqr | time
  name: "My tool",
  desc: "One short sentence about what it does.",
  keywords: "words for search",
  icon: Braces,                        // any lucide-react icon
  sample: { label: "Example", text: "x…" },          // optional "Try an example" button (must pass detect)
  detect: (t) => (t.startsWith("x") ? { score: 0.7, note: "Looks like an x" } : null), // optional
  component: MyTool,
};
```

2. Add it to the array in `src/tools/<category>/index.ts`.

Detection scores: 0.95 unambiguous and validated, 0.9 strong, 0.8 good, 0.5–0.7 plausible,
≤ 0.4 secondary. Keep `detect` fast; it runs on every keystroke on the home page.

Only pins, recently used tools and the theme are kept in this browser's localStorage.
Keys, secrets and the values you paste are never saved: they live only in the open tab.
RSA encrypt starts empty (paste your own public key; a sample key is offered for testing and
is clearly marked), masks the value field, warns about keys under 2048 bits, and shows the
key's SHA-256 fingerprint so you can check it with the key owner.
