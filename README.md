# TabkitTool

Offline developer tools in one tab: JSON, XML, YAML/CSV, Base64, URLs, hex, RSA,
JWT, hashes, PEM keys and certificates, KHQR, Unix timestamps and UUIDs.

Paste anything into the box on the home page and it suggests the matching tool, or type
to search. Everything runs in the browser and the built site loads nothing from the internet
(fonts included), so it works fully offline. Nothing you paste is uploaded unless you sign in
and turn on [synced history](#accounts-and-synced-history), which is end-to-end encrypted.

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
| Data & text | JSON formatter, JSON converter (JSON / YAML / XML / CSV), JSON to TypeScript & Kotlin, JSONPath query, XML formatter, Text compare |
| Encoding | URL encode & parse, Base64 encode & decode, Base64 to image, Base64 file, Hex converter |
| Security | RSA encrypt, RSA decrypt, RSA key generator, JWT decoder, Hash & HMAC, PEM & cert inspector |
| KHQR | KHQR decoder, KHQR builder |
| Time & IDs | Unix timestamp, Cron explainer, UUID generator |
| Web & design | Color converter (HEX / RGB / HSL / OKLCH / Android / Swift, contrast, shades), QR code generator (link, text, Wi-Fi, contact, email, SMS, call) |

**RSA encrypt** gives the same result format as this Kotlin code:
`Cipher.getInstance("RSA/ECB/PKCS1Padding")` with an `X509EncodedKeySpec` public key,
UTF-8 input and Base64 output. The output differs on every run because of random padding;
that is normal, and any of them decrypts. **RSA decrypt** is the reverse with a
`PKCS8EncodedKeySpec` private key. Both are tested against Node's OpenSSL.

## Accounts and synced history

Optional. People can sign in (email link or Google) and keep a history of their tool inputs
that follows them across devices. It is **end-to-end encrypted**: each user sets a history
passphrase, which becomes an AES-256-GCM key in their browser (PBKDF2-SHA-256, 600,000 rounds).
Supabase stores only ciphertext, a salt and a check value, so neither the site owner nor
Supabase can read anyone's history. A forgotten passphrase can't be recovered.

What is saved: each tool's main input, about 1.5 s after the user stops typing, and only what
they typed, pasted, dropped or opened (never samples). JWTs and anything containing a private
key are skipped unless the user allows secrets. RSA private keys, HMAC keys, RSA messages,
generated key pairs and Wi-Fi QR passwords are never saved. Users can pause, lock, export and
delete, and choose how long entries are kept (default 30 days).

Without the settings below, the History button is hidden and the site works as before.

### Set it up

1. **Create a project** at [supabase.com](https://supabase.com) (the free plan is enough).
2. **Create the tables:** in the dashboard open *SQL Editor → New query*, paste
   [`supabase/schema.sql`](supabase/schema.sql) and run it. It creates two tables with
   Row Level Security, so each user can only reach their own rows.
3. **Allow your site to receive sign-ins:** *Authentication → URL Configuration*:
   - *Site URL*: your live address, e.g. `https://your-app.vercel.app`
   - *Redirect URLs*: add `https://your-app.vercel.app/**` and `http://localhost:5173/**`
4. **Email link** works out of the box (*Authentication → Sign In / Providers → Email*).
   Supabase's built-in mail sender allows only a few emails per hour; for real use add your
   own SMTP under *Authentication → Emails → SMTP Settings*.
5. **Google sign-in:**
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an
     *OAuth client ID* of type *Web application*. Under *Authorized redirect URIs* add
     `https://<your-project-ref>.supabase.co/auth/v1/callback`.
   - In Supabase, *Authentication → Sign In / Providers → Google*: turn it on and paste the
     client ID and secret.
6. **Give the site the project's address and public key** (*Project Settings → API*):
   - Locally: copy `.env.example` to `.env.local` and fill in both values.
   - On Vercel: *Project → Settings → Environment Variables*, add `VITE_SUPABASE_URL` and
     `VITE_SUPABASE_ANON_KEY`, then redeploy.

   The anon key is designed to be public; Row Level Security protects the data. Never put the
   `service_role` key in the site.

Sign-in needs the site served over `https://` (or `http://localhost`); it can't return to
`dist/index.html` opened from disk. To remove a user completely, delete them under
*Authentication → Users*: their history rows are deleted with them.

For tests, `VITE_CLOUD_MOCK=1 npx vite build` builds a copy with a fake in-browser backend.

## Project layout

```
index.html                 page shell (Vite entry)
src/main.tsx, App.tsx      app root: header, routes, footer, palette, toasts
src/core/                  tool types, categories, registry + paste detection, app state (routing, pins, theme)
src/components/ui.tsx      shared building blocks for tool pages (Pane, Field, CodeArea, Button, Status, ...)
src/pages/                 Home (search/paste box + tool grid), ToolPage and HistoryPage
src/lib/                   bytes/Base64/hex, ASN.1 + PEM, RSA, clipboard/download, localStorage,
                           history (vault.ts encryption, cloud.ts Supabase, history.ts sync + useRecord)
supabase/schema.sql        tables and access rules for synced history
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
   For History, call `useRecord(text)` (from `src/lib/history.ts`) with the tool's main input.
   Pass `{ secret: true }` for tokens, and never pass keys or passwords.

Detection scores: 0.95 unambiguous and validated, 0.9 strong, 0.8 good, 0.5–0.7 plausible,
≤ 0.4 secondary. Keep `detect` fast; it runs on every keystroke on the home page.

This browser's localStorage keeps only settings: pins, recently used tools, theme, sounds and
each tool's options. Values you paste live only in the open tab, unless the user signs in and
turns on synced history, which saves them end-to-end encrypted (keys and secrets excluded).
RSA encrypt starts empty (paste your own public key; a sample key is offered for testing and
is clearly marked), masks the value field, warns about keys under 2048 bits, and shows the
key's SHA-256 fingerprint so you can check it with the key owner.
