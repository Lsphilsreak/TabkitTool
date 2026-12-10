# DevToolbox

Offline developer tools in one website: JSON, XML, Base64, URLs, RSA, JWT,
hashes, PEM keys and certificates, KHQR, timestamps and UUIDs.

Paste anything into the box on the home page and it suggests the matching tool.
Everything runs in the browser. Nothing you paste is uploaded, and the site
has no dependencies, so it works without internet (only the Inter font loads
online, with a system-font fallback).

## Run it

Double-click `index.html`, or serve the folder:

```bash
python3 -m http.server 8080     # then open http://localhost:8080
```

Some tools (RSA key generator, Hash & HMAC, JWT verify) use the browser's Web
Crypto API. It works from `file://` and `http://localhost`. On another host the
site must be served over HTTPS.

Shortcuts: `⌘K` / `Ctrl+K` or `/` opens search; on the home page, `Enter`
opens the suggested tool for a one-line paste (`⌘/Ctrl+Enter` for multi-line).

## Tools

| Category | Tools |
|---|---|
| Data & text | JSON formatter, JSON converter (JSON / YAML / XML / CSV), JSONPath query, XML formatter, Text compare |
| Encoding | URL encode & parse, Base64 file, Base64 to image, Base64 text, Hex converter |
| Security | RSA encrypt, RSA decrypt, RSA key generator, JWT decoder, Hash & HMAC, PEM & cert inspector |
| KHQR | KHQR decoder, KHQR builder |
| Time & IDs | Unix timestamp, UUID generator |

**RSA encrypt** gives the same result format as this Kotlin code:
`Cipher.getInstance("RSA/ECB/PKCS1Padding")` with an `X509EncodedKeySpec` public
key, UTF-8 input and Base64 output. The output is different on every run
because of random padding, which is normal; any of them decrypts.

## Project layout

```
index.html              page shell: header, search palette, script tags
css/style.css           all styles, light and dark mode
js/core.js              registry, router, home page, paste detection, search, pins
js/lib/rsa.js           RSA public-key parsing + PKCS#1 v1.5 encryption
js/tools/*.js           one file per category; each calls DT.register(...)
test/smoke.sh           opens every tool in headless Chrome and reports errors
```

## Adding a tool

Add a `DT.register({...})` call to a file in `js/tools/` (or a new file listed
in `index.html` before `DT.start()`). See `js/tools/rsa-encrypt.js` for a full
example.

```js
{
  DT.register({
    id: "my-tool",                 // used in the URL: index.html#my-tool
    cat: "data",                   // data | encoding | security | khqr | time
    name: "My tool",
    desc: "One short sentence about what it does.",
    keywords: "words for search",
    icon: '<path d="M4 12h16"/>',  // inner SVG for a 24x24 stroke icon
    sample: { label: "An x", text: "x…" }, // optional: "Try an example" button on the home page (must pass detect)
    detect(text) {                 // optional: claim pasted text on the home page
      return text.startsWith("x") ? { score: 0.7, note: "Looks like an x" } : null;
    },
    render(root, ctx) {            // ctx.input = text pasted on the home page, or null
      root.innerHTML = `<div class="pane"><textarea class="code" id="mt-in"></textarea></div>`;
    },
  });
}
```

Shared classes for tool layouts are in the "shared tool UI" section of
`css/style.css` (`.tool-grid`, `.pane`, `.btn`, `.seg`, `.status`, `table.kv`, ...).
Helpers on `DT` include `copy` / `bindCopy` (with a "Copied" toast), `toast(text)`,
`plural(n, word)`, `status`, `seg`, `download` and the byte/Base64/hex converters.

## Test

```bash
test/smoke.sh               # home page + every tool; needs Google Chrome
test/smoke.sh jwt-decoder   # one tool
```

Pins, recently used tools, theme and an optionally remembered RSA public key
are kept in this browser's localStorage. Private keys and secrets are never saved.
