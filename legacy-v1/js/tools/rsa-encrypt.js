/* RSA encrypt: same output as Kotlin String.encryptRSA(publicKey), RSA/ECB/PKCS1Padding.
   This file is the reference example for how a tool is written. */
{
  const SAMPLE_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr54VzaGU2/1yLd/0oe1+3B8ASvFeLVsCVtSWEbRpxBx7t4P1LsQGrmHuZmN8BMOl+qZSZHXNqiNhLs/LotY3ZMCwj3cKYB1Xmk65vWJLvLtHmANz0zxftCZPpIiW3psJaYBODn9dQ/ISuaHxE8fW/8zsGrRTUOgkt8zlIVUqON8bzxxOrz9Vw2d9Q130HKxx7cPebboGuAkkFjraRVMaxlbZzRelmgnFmSmx5SATD8uUb7WJcpxU7eXbaTib90HU4gT1E9b+jtj2jBJoYe7Z90Uh9qfadZju54dndxWYMa6R+EG7+MF/0iBNXNZ/nXcTZmp6IPHePCe0ZoSM/MXyhQIDAQAB";
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

  DT.register({
    id: "rsa-encrypt",
    cat: "security",
    name: "RSA encrypt",
    desc: "Encrypt text with a public key, RSA/ECB/PKCS1Padding, Base64 out.",
    keywords: "rsa public key pkcs1 encrypt cipher kotlin java pin password",
    sample: { label: "RSA public key", text: "-----BEGIN PUBLIC KEY-----\n" + SAMPLE_KEY.match(/.{1,64}/g).join("\n") + "\n-----END PUBLIC KEY-----" },
    icon: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/><path d="M12 14.5v2.5"/>',

    detect(text) {
      const t = text.trim();
      if (/-----BEGIN (RSA )?PUBLIC KEY-----/.test(t)) return { score: 0.8, note: "RSA public key: encrypt values with it" };
      if (/^MII[A-Za-z0-9+/=\s]{100,}$/.test(t)) {
        try { const k = RsaTool.parsePublicKey(t); return { score: 0.8, note: `RSA ${k.bits}-bit public key: encrypt values with it` }; }
        catch { return null; }
      }
      return null;
    },

    render(root, ctx) {
      root.innerHTML = `
        <div class="tool-grid">
          <div class="pane">
            <div class="field">
              <div class="lbl-row"><label for="rsa-key">Public key</label><button type="button" class="btn sm" id="rsa-clear">Clear</button></div>
              <textarea class="code short" id="rsa-key" rows="5" spellcheck="false" autocomplete="off" placeholder="Paste a Base64 public key (MIIBIjANBgkqh…) or a PEM block"></textarea>
              <p class="note" id="rsa-sample">A sample 2048-bit key is loaded. Paste your own to replace it.</p>
              <p class="status" id="rsa-key-status" role="status"></p>
              <div class="opts"><label><input type="checkbox" id="rsa-remember"> Remember this key in this browser</label></div>
            </div>
            <div class="seg" id="rsa-mode"><button type="button" data-v="single">Single value</button><button type="button" data-v="batch">Batch</button></div>
            <div class="field" id="rsa-single">
              <div class="lbl-row"><label for="rsa-plain">Text to encrypt</label><button type="button" class="btn sm" id="rsa-mask">Hide</button></div>
              <input class="text mono" type="text" id="rsa-plain" value="111111" spellcheck="false" autocomplete="off">
            </div>
            <div class="field" id="rsa-batch-box" hidden>
              <label for="rsa-batch">Values, one per line</label>
              <textarea class="code short" id="rsa-batch" rows="5" spellcheck="false">111111\n123456\npassword@2026</textarea>
            </div>
            <p class="note" id="rsa-count"></p>
          </div>
          <div class="pane">
            <div class="pane-head">
              <h2 id="rsa-out-h">Encrypted, Base64</h2>
              <div class="actions"><button type="button" class="btn" id="rsa-again">Encrypt again</button><button type="button" class="btn primary" id="rsa-copy">Copy</button></div>
            </div>
            <textarea class="code" id="rsa-out" readonly spellcheck="false" aria-label="Encrypted output"></textarea>
            <p class="status" id="rsa-out-status" role="status"></p>
            <dl class="figs">
              <div><dt>Key size</dt><dd id="rsa-bits">–</dd></div>
              <div><dt>Exponent</dt><dd id="rsa-exp">–</dd></div>
              <div><dt>Max input</dt><dd id="rsa-max">–</dd></div>
              <div><dt>Output length</dt><dd id="rsa-len">–</dd></div>
            </dl>
            <p class="note">The output changes on every run because PKCS#1 v1.5 adds random padding. Java and Kotlin do the same, and the private key decrypts every result. Matches <code>Cipher.getInstance("RSA/ECB/PKCS1Padding")</code> with an X.509 key and UTF-8 input.</p>
          </div>
        </div>`;

      const $ = (sel) => DT.$(root, sel);
      const keyEl = $("#rsa-key"), plainEl = $("#rsa-plain"), batchEl = $("#rsa-batch"), outEl = $("#rsa-out");
      let key = null;

      const saved = DT.store.get("rsa-key", null);
      $("#rsa-remember").checked = Boolean(saved);
      keyEl.value = ctx.input && /PUBLIC KEY|^\s*MII/.test(ctx.input) ? ctx.input.trim() : (saved || SAMPLE_KEY);

      const lines = () => batchEl.value.replace(/\r/g, "").split("\n").filter((l, i, a) => l !== "" || i < a.length - 1);

      function parseKey() {
        $("#rsa-sample").hidden = keyEl.value.trim() !== SAMPLE_KEY;
        const st = $("#rsa-key-status");
        key = null;
        if (!keyEl.value.trim()) DT.status(st, "Paste the public key you were given.");
        else {
          try {
            key = RsaTool.parsePublicKey(keyEl.value);
            DT.status(st, `Valid RSA public key, ${key.bits} bits, ${key.format}.` + (key.javaCompatible ? "" : " Java's X509EncodedKeySpec needs the BEGIN PUBLIC KEY form."), key.javaCompatible ? "ok" : "warn");
          } catch (e) { DT.status(st, e.message, "err"); }
        }
        if ($("#rsa-remember").checked) DT.store.set("rsa-key", keyEl.value.trim());
        $("#rsa-bits").textContent = key ? key.bits + " bits" : "–";
        $("#rsa-exp").textContent = key ? key.e.toString() : "–";
        $("#rsa-max").textContent = key ? plural(key.maxInputBytes, "byte") : "–";
        $("#rsa-len").textContent = key ? plural(4 * Math.ceil(key.byteLength / 3), "char") : "–";
        encrypt();
      }

      function encrypt() {
        const st = $("#rsa-out-status");
        const batch = mode.value === "batch";
        const values = batch ? lines() : [plainEl.value];
        const longest = values.reduce((m, v) => Math.max(m, RsaTool.byteLength(v)), 0);
        $("#rsa-count").textContent = (batch ? plural(values.length, "value") + ", longest " : "") + plural(longest, "byte") + (key ? ` of ${key.maxInputBytes} allowed` : "");
        if (!key) { outEl.value = ""; DT.status(st, "Add a valid public key to see the result."); return; }
        try {
          outEl.value = values.map((v, i) => {
            try { return RsaTool.encryptRSA(v, key); }
            catch (e) { throw new Error((batch ? `Line ${i + 1}: ` : "") + e.message); }
          }).join("\n");
          DT.status(st, batch ? `Encrypted ${plural(values.length, "line")}, one result per line in the same order.` : `Encrypted ${plural(longest, "byte")}.`, "ok");
        } catch (e) { outEl.value = ""; DT.status(st, e.message, "err"); }
      }

      const mode = DT.seg($("#rsa-mode"), (v) => {
        $("#rsa-single").hidden = v !== "single";
        $("#rsa-batch-box").hidden = v !== "batch";
        $("#rsa-out-h").textContent = v === "single" ? "Encrypted, Base64" : "Encrypted, one per line";
        encrypt();
      });

      keyEl.addEventListener("input", parseKey);
      plainEl.addEventListener("input", encrypt);
      batchEl.addEventListener("input", encrypt);
      $("#rsa-again").addEventListener("click", encrypt);
      $("#rsa-clear").addEventListener("click", () => { keyEl.value = ""; parseKey(); keyEl.focus(); });
      $("#rsa-remember").addEventListener("change", (e) => {
        if (e.target.checked) DT.store.set("rsa-key", keyEl.value.trim()); else DT.store.remove("rsa-key");
      });
      $("#rsa-mask").addEventListener("click", (e) => {
        const hide = plainEl.type === "text";
        plainEl.type = hide ? "password" : "text";
        e.currentTarget.textContent = hide ? "Show" : "Hide";
      });
      DT.bindCopy($("#rsa-copy"), () => outEl.value);
      parseKey();
    },
  });
}
