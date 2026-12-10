/*
 * DevToolbox core: tool registry, router, home page, paste detection,
 * search palette, menus, pins, recents, theme, and helpers for tools.
 *
 * A tool file calls DT.register({...}). See README.md "Adding a tool".
 */
(function () {
  "use strict";

  const CATS = [
    { id: "data", name: "Data & text", topic: "JSON", blurb: "Format, convert, query and compare structured text." },
    { id: "encoding", name: "Encoding", topic: "Base64", blurb: "Encode and decode text, images and files." },
    { id: "security", name: "Security", topic: "RSA keys", blurb: "Keys, tokens, hashes and encryption." },
    { id: "khqr", name: "KHQR", topic: "KHQR", blurb: "Decode and build Bakong KHQR payment strings." },
    { id: "time", name: "Time & IDs", topic: "timestamps", blurb: "Timestamps and unique IDs." },
  ];
  const catById = Object.fromEntries(CATS.map((c) => [c.id, c]));
  const tools = [];
  const byId = {};

  /* ---------- storage ---------- */
  const PREFIX = "devtoolbox:";
  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem(PREFIX + k); return v == null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch { /* unavailable */ } },
    remove(k) { try { localStorage.removeItem(PREFIX + k); } catch { /* unavailable */ } },
  };

  /* ---------- small helpers ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (root, sel) => root.querySelector(sel);
  const $$ = (root, sel) => Array.from(root.querySelectorAll(sel));

  function debounce(fn, ms = 150) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  /** "a", "a and b", "a, b and c" */
  const joinList = (xs) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];

  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function toast(text) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.innerHTML = CHECK + "<span></span>";
    el.lastChild.textContent = text;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 1600);
  }

  function status(el, text, kind) {
    el.textContent = text || "";
    el.className = "status" + (kind ? " " + kind : "");
  }

  async function copy(text, btn) {
    if (text == null || text === "") return false;
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.append(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
    }
    if (btn) {
      const label = btn.dataset.label || btn.textContent;
      btn.dataset.label = label;
      btn.textContent = ok ? "Copied" : "Copy failed";
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.textContent = label; }, 1500);
    }
    if (ok) toast("Copied to clipboard");
    return ok;
  }

  function bindCopy(btn, getText) {
    btn.addEventListener("click", () => copy(getText(), btn));
  }

  function download(filename, data, mime = "application/octet-stream") {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /** Segmented control: <div class="seg"><button data-v="a">A</button>...</div> */
  function seg(el, onChange, initial) {
    const btns = $$(el, "button");
    let value = initial ?? btns[0]?.dataset.v;
    const paint = () => btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === value)));
    btns.forEach((b) => b.addEventListener("click", () => {
      if (value === b.dataset.v) return;
      value = b.dataset.v; paint(); onChange && onChange(value);
    }));
    paint();
    return { get value() { return value; }, set(v) { value = v; paint(); } };
  }

  /* bytes / text */
  const utf8 = { encode: (s) => new TextEncoder().encode(s), decode: (b, fatal = false) => new TextDecoder("utf-8", { fatal }).decode(b) };
  function bytesToB64(bytes, urlSafe = false) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    let s = btoa(bin);
    if (urlSafe) s = s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return s;
  }
  function b64ToBytes(s) {
    s = String(s).replace(/^data:[^,]*,/, "").replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("Not valid Base64.");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const bytesToHex = (b, sep = "") => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(sep);
  function hexToBytes(h) {
    h = String(h).replace(/^0x/i, "").replace(/[\s:,-]/g, "");
    if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error("Not valid hex.");
    const out = new Uint8Array(h.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
    return out;
  }
  function formatBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  /* ---------- registry ---------- */
  function register(t) {
    if (!t || !t.id || byId[t.id]) { console.warn("DevToolbox: bad or duplicate tool", t && t.id); return; }
    if (!catById[t.cat]) { console.warn("DevToolbox: unknown category", t.cat); return; }
    tools.push(t);
    byId[t.id] = t;
  }

  const ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const iconHtml = (t, cls = "") => `<span class="ic ic-${t.cat} ${cls}"><svg ${ICON_ATTRS}>${t.icon || '<rect x="5" y="5" width="14" height="14" rx="3"/>'}</svg></span>`;
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z"/></svg>';
  const ARROW = '<svg class="card-go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';

  /* ---------- pins & recents ---------- */
  const DEFAULT_PINS = ["khqr-decoder", "json-formatter", "rsa-encrypt"];
  const DEFAULT_RECENT = ["url-encode", "base64-file", "base64-image", "base64-text"];
  const getPins = () => store.get("pins", DEFAULT_PINS).filter((id) => byId[id]);
  const isPinned = (id) => getPins().includes(id);
  function togglePin(id) {
    const pins = getPins();
    const i = pins.indexOf(id);
    if (i >= 0) pins.splice(i, 1); else pins.push(id);
    store.set("pins", pins);
    $$(document, `[data-pin="${id}"]`).forEach(paintPin);
    renderPinMenu();
    if (!location.hash) renderShortcuts();
  }
  function paintPin(btn) {
    const on = isPinned(btn.dataset.pin);
    btn.setAttribute("aria-pressed", String(on));
    btn.title = on ? "Unpin" : "Pin";
    const lbl = btn.querySelector(".pin-label");
    if (lbl) lbl.textContent = on ? "Pinned" : "Pin";
  }
  const getRecent = () => store.get("recent", DEFAULT_RECENT).filter((id) => byId[id]);
  function pushRecent(id) {
    const r = getRecent().filter((x) => x !== id);
    r.unshift(id);
    store.set("recent", r.slice(0, 6));
  }

  /* ---------- detection ---------- */
  function detect(text) {
    const res = [];
    if (!text || !text.trim()) return res;
    for (const t of tools) {
      if (!t.detect) continue;
      try {
        const r = t.detect(text);
        if (r && r.score > 0) res.push({ tool: t, score: r.score, note: r.note || "" });
      } catch { /* a detector must never break the page */ }
    }
    return res.sort((a, b) => b.score - a.score);
  }

  /* ---------- routing ---------- */
  let pendingInput = null;
  const app = () => document.getElementById("app");

  function open(id, input) {
    pendingInput = input ?? null;
    if (location.hash === "#" + id) route(); else location.hash = id;
  }

  function route() {
    closeMenus();
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && byId[id]) renderTool(byId[id]);
    else renderHome();
    window.scrollTo(0, 0);
  }

  /* ---------- home ---------- */
  const BRACE = (side) => `<svg class="brace ${side}" viewBox="0 0 40 300" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="${
    side === "left"
      ? "M34 3C18 3 17 14 17 34V118C17 138 14 146 5 150C14 154 17 162 17 182V266C17 286 18 297 34 297"
      : "M6 3C22 3 23 14 23 34V118C23 138 26 146 35 150C26 154 23 162 23 182V266C23 286 22 297 6 297"
  }"/></svg>`;

  function chip(t) {
    return `<a class="chip cat-${t.cat}" href="#${t.id}">${iconHtml(t, "sm")}<span>${esc(t.name)}</span></a>`;
  }

  function renderShortcuts() {
    const box = document.getElementById("shortcuts");
    if (!box) return;
    const pins = getPins().map((id) => byId[id]);
    const recent = getRecent().filter((id) => !getPins().includes(id)).map((id) => byId[id]);
    box.innerHTML =
      (pins.length ? `<div class="sc-block"><h2 class="short-h"><span class="star-ic">${STAR}</span>Pinned</h2><div class="chips">${pins.map(chip).join("")}</div></div>` : "") +
      (recent.length ? `<div class="sc-block"><h2 class="short-h">Recently used</h2><div class="chips">${recent.map(chip).join("")}</div></div>` : "");
  }

  function card(t) {
    return `<div class="card cat-${t.cat}">
      <a class="card-link" href="#${t.id}">${iconHtml(t)}<span class="card-text"><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span></a>
      ${ARROW}
      <button type="button" class="pin" data-pin="${t.id}" aria-label="Pin ${esc(t.name)}">${STAR}</button>
    </div>`;
  }

  const META = (text) => `<li>${CHECK}${text}</li>`;
  const CLIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4.5" width="12" height="16" rx="2.5"/><path d="M9.5 4.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v.5M9.5 10h5M9.5 14h3.5"/></svg>';

  function renderHome() {
    document.title = "DevToolbox";
    const n = tools.length;
    const cats = CATS.filter((c) => tools.some((t) => t.cat === c.id));
    app().innerHTML = `
      <div class="hero-band">
      <section class="hero wrap">
        <div class="hero-text">
          <span class="eyebrow"><i class="live"></i>Runs offline. Nothing you paste is uploaded.</span>
          <h1>Paste anything.<br><span class="grad">Get the right tool.</span></h1>
          <p class="lede">${plural(n, "tool")} for ${esc(joinList(cats.map((c) => c.topic)))}. Everything runs in this browser, so keys and customer data stay on your device.</p>
          <ul class="hero-meta">${META("No sign-up")}${META("Works without internet")}${META("Light and dark mode")}</ul>
          <div id="shortcuts"></div>
        </div>
        <div class="paste-wrap" id="paste-wrap">
          ${BRACE("left")}
          <div class="paste">
            <div class="paste-bar">
              <span class="paste-title">${CLIP}Paste box</span>
              <span class="paste-count" id="paste-count"></span>
              <button type="button" class="btn sm ghost" id="paste-clear" hidden>Clear</button>
            </div>
            <textarea id="paste" spellcheck="false" autocomplete="off" aria-label="Paste anything"
              placeholder="Paste JSON, a JWT, a KHQR string, Base64 or an image data URI, a PEM key, a Unix timestamp, a URL…"></textarea>
            <div class="paste-foot" id="paste-result" aria-live="polite"></div>
          </div>
          ${BRACE("right")}
        </div>
      </section>
      </div>
      <section class="all wrap" aria-labelledby="all-h">
        <div class="all-head">
          <div><h2 id="all-h">All tools</h2><p>Pick one directly, or press <kbd>/</kbd> to search.</p></div>
          <span class="count-pill">${plural(n, "tool")}, all offline</span>
        </div>
        ${cats.map((c) => {
          const list = tools.filter((t) => t.cat === c.id);
          return `<div class="cat-row" id="cat-${c.id}">
            <div class="cat-name"><h3><i class="dot dot-${c.id}"></i>${esc(c.name)}<span class="n">${list.length}</span></h3><p>${esc(c.blurb)}</p></div>
            <div class="cards">${list.map(card).join("")}</div>
          </div>`;
        }).join("")}
      </section>`;
    renderShortcuts();
    $$(app(), "[data-pin]").forEach(paintPin);

    const ta = document.getElementById("paste");
    const out = document.getElementById("paste-result");
    let matches = [];
    const wrap = document.getElementById("paste-wrap");
    const count = document.getElementById("paste-count");
    const clear = document.getElementById("paste-clear");
    // Tools may offer a sample ({ label, text }); show the ones their own detector recognises.
    const samples = tools.filter((t) => t.sample && detect(t.sample.text).some((m) => m.tool === t));
    const idle = () => {
      out.innerHTML = '<div class="idle"><span class="ring"></span><span>The matching tool shows up here. Your text stays in this tab.</span></div>' +
        (samples.length ? `<div class="try"><span class="muted">Try an example:</span>${samples.map((t) => `<button type="button" class="chip cat-${t.cat}" data-sample="${t.id}">${iconHtml(t, "sm")}<span>${esc(t.sample.label)}</span></button>`).join("")}</div>` : "");
    };
    const update = () => {
      const text = ta.value;
      const lines = text ? text.split("\n").length : 0;
      count.textContent = text ? `${plural(text.length, "char")} · ${plural(lines, "line")}` : "";
      clear.hidden = !text;
      wrap.classList.remove("has-match");
      if (!text.trim()) { matches = []; idle(); return; }
      matches = detect(text);
      if (!matches.length) {
        out.innerHTML = '<div class="idle"><span class="ring warn"></span><span>No tool recognises this. Pick one from <a href="#all-h">All tools</a> below.</span></div>';
        return;
      }
      wrap.classList.add("has-match");
      const [best, ...rest] = matches;
      out.innerHTML = `
        <button type="button" class="match" data-open="${best.tool.id}">
          ${iconHtml(best.tool)}
          <span class="match-text"><b>${esc(best.tool.name)}</b><small>${esc(best.note || best.tool.desc)}</small></span>
          <span class="match-go">Open <kbd>↵</kbd></span>
        </button>
        ${rest.length ? `<div class="also"><span class="muted">Also:</span>${rest.slice(0, 3).map((m) => `<button type="button" class="chip" data-open="${m.tool.id}">${iconHtml(m.tool, "sm")}<span>${esc(m.tool.name)}</span></button>`).join("")}</div>` : ""}`;
    };
    ta.addEventListener("input", debounce(update, 120));
    ta.addEventListener("keydown", (e) => {
      // Enter opens the match for one-line pastes; Cmd/Ctrl+Enter always does.
      if (e.key !== "Enter" || e.shiftKey) return;
      matches = detect(ta.value);
      if (!matches.length) return;
      if (e.metaKey || e.ctrlKey || !ta.value.trim().includes("\n")) { e.preventDefault(); open(matches[0].tool.id, ta.value); }
    });
    out.addEventListener("click", (e) => {
      const s = e.target.closest("[data-sample]");
      if (s) { ta.value = byId[s.dataset.sample].sample.text; update(); ta.focus(); return; }
      const b = e.target.closest("[data-open]");
      if (b) open(b.dataset.open, ta.value);
    });
    clear.addEventListener("click", () => { ta.value = ""; update(); ta.focus(); });
    idle();
  }

  /* ---------- tool page ---------- */
  function renderTool(t) {
    document.title = t.name + " · DevToolbox";
    const input = pendingInput;
    pendingInput = null;
    pushRecent(t.id);
    const cat = catById[t.cat];
    const related = tools.filter((x) => x.cat === t.cat && x.id !== t.id);
    app().innerHTML = `
      <div class="tool-page wrap">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="#">All tools</a><span class="sep">/</span><a href="#" data-cat="${cat.id}">${esc(cat.name)}</a></nav>
        <div class="tool-head">
          <span class="cat-${t.cat}">${iconHtml(t, "lg")}</span>
          <div class="tool-title"><h1>${esc(t.name)}</h1><p>${esc(t.desc)}</p></div>
          <button type="button" class="btn pin-btn" data-pin="${t.id}">${STAR}<span class="pin-label">Pin</span></button>
        </div>
        <div class="tool-body" id="tool-body"></div>
        ${related.length ? `<div class="related"><h2 class="short-h">More in ${esc(cat.name)}</h2><div class="chips">${related.map(chip).join("")}</div></div>` : ""}
      </div>`;
    $$(app(), "[data-pin]").forEach(paintPin);
    const body = document.getElementById("tool-body");
    try {
      t.render(body, { input });
    } catch (e) {
      console.error(e);
      body.innerHTML = `<div class="tool-error">This tool failed to load: ${esc(e.message)}</div>`;
    }
  }

  /* ---------- header: menus, pins, palette, theme ---------- */
  function buildNav() {
    const nav = document.getElementById("menus");
    nav.innerHTML = CATS.map((c) => {
      const list = tools.filter((t) => t.cat === c.id);
      if (!list.length) return "";
      return `<div class="menu">
        <button type="button" class="menu-btn" aria-expanded="false" aria-controls="menu-${c.id}">${esc(c.name)}${CHEV}</button>
        <div class="menu-pop" id="menu-${c.id}" hidden>
          ${list.map((t) => `<a class="menu-item" href="#${t.id}">${iconHtml(t)}<span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span></a>`).join("")}
        </div>
      </div>`;
    }).join("");
    renderPinMenu();
  }

  function renderPinMenu() {
    const pop = document.getElementById("pin-pop");
    if (!pop) return;
    const pins = getPins().map((id) => byId[id]);
    pop.innerHTML = pins.length
      ? pins.map((t) => `<a class="menu-item" href="#${t.id}">${iconHtml(t)}<span><b>${esc(t.name)}</b><small>${esc(catById[t.cat].name)}</small></span></a>`).join("")
      : '<p class="menu-empty">No pinned tools yet. Use the star on any tool to keep it here.</p>';
  }

  function closeMenus(except) {
    $$(document, ".menu-btn[aria-expanded=true], #pin-btn[aria-expanded=true]").forEach((b) => {
      if (b === except) return;
      b.setAttribute("aria-expanded", "false");
      document.getElementById(b.getAttribute("aria-controls")).hidden = true;
    });
  }

  function toggleMenu(btn) {
    const pop = document.getElementById(btn.getAttribute("aria-controls"));
    const openNow = btn.getAttribute("aria-expanded") !== "true";
    closeMenus(btn);
    btn.setAttribute("aria-expanded", String(openNow));
    pop.hidden = !openNow;
  }

  /* palette */
  let palIndex = 0;
  let palList = [];
  function score(t, q) {
    if (!q) return 1;
    const name = t.name.toLowerCase();
    const hay = (t.name + " " + t.desc + " " + (t.keywords || "") + " " + catById[t.cat].name).toLowerCase();
    if (name.startsWith(q)) return 4;
    if (name.includes(q)) return 3;
    if (q.split(/\s+/).every((w) => hay.includes(w))) return 2;
    return 0;
  }
  function renderPalette() {
    const q = document.getElementById("pal-q").value.trim().toLowerCase();
    palList = tools.map((t) => ({ t, s: score(t, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.t);
    palIndex = Math.min(palIndex, Math.max(0, palList.length - 1));
    const ul = document.getElementById("pal-list");
    ul.innerHTML = palList.length
      ? palList.map((t, i) => `<li role="option" id="pal-${t.id}" aria-selected="${i === palIndex}" data-id="${t.id}">${iconHtml(t)}<span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span><span class="muted pal-cat">${esc(catById[t.cat].name)}</span></li>`).join("")
      : '<li class="pal-empty">No tool matches. Try "base64", "jwt" or "khqr".</li>';
    const sel = ul.querySelector("[aria-selected=true]");
    if (sel) { sel.scrollIntoView({ block: "nearest" }); document.getElementById("pal-q").setAttribute("aria-activedescendant", sel.id); }
  }
  function openPalette() {
    const pal = document.getElementById("palette");
    pal.hidden = false;
    const q = document.getElementById("pal-q");
    q.value = ""; palIndex = 0; renderPalette(); q.focus();
  }
  function closePalette() { document.getElementById("palette").hidden = true; }

  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    store.set("theme", t);
  }
  function currentTheme() {
    return document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }

  function bindHeader() {
    document.addEventListener("click", (e) => {
      const mb = e.target.closest(".menu-btn, #pin-btn");
      if (mb) { toggleMenu(mb); return; }
      if (e.target.closest(".menu-item")) { closeMenus(); return; }
      if (!e.target.closest(".menu-pop, #pin-pop")) closeMenus();
      const pin = e.target.closest("[data-pin]");
      if (pin) { e.preventDefault(); togglePin(pin.dataset.pin); return; }
      const cat = e.target.closest("[data-cat]");
      if (cat) {
        e.preventDefault();
        const id = cat.dataset.cat;
        if (location.hash) { history.pushState(null, "", location.pathname + location.search); route(); }
        const row = document.getElementById("cat-" + id);
        if (row) row.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    document.getElementById("search-btn").addEventListener("click", openPalette);
    document.getElementById("theme-btn").addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));
    document.getElementById("pal-q").addEventListener("input", () => { palIndex = 0; renderPalette(); });
    document.getElementById("pal-list").addEventListener("click", (e) => {
      const li = e.target.closest("[data-id]");
      if (li) { closePalette(); open(li.dataset.id); }
    });
    document.getElementById("palette").addEventListener("click", (e) => { if (e.target.id === "palette") closePalette(); });
    document.getElementById("pal-q").addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); palIndex = Math.min(palIndex + 1, palList.length - 1); renderPalette(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); palIndex = Math.max(palIndex - 1, 0); renderPalette(); }
      else if (e.key === "Enter" && palList[palIndex]) { e.preventDefault(); const id = palList[palIndex].id; closePalette(); open(id); }
    });
    document.addEventListener("keydown", (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
      else if (e.key === "/" && !typing) { e.preventDefault(); openPalette(); }
      else if (e.key === "Escape") { closePalette(); closeMenus(); }
    });
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    document.getElementById("kbd-mod").textContent = mac ? "⌘" : "Ctrl";
    const foot = document.getElementById("kbd-foot");
    if (foot) foot.textContent = mac ? "⌘ K" : "Ctrl K";
  }

  function start() {
    buildNav();
    bindHeader();
    window.addEventListener("hashchange", route);
    route();
  }

  window.addEventListener("error", (e) => { document.documentElement.dataset.jsError = e.message; });

  window.DT = {
    register, start, open, store, esc, $, $$, debounce, status, copy, bindCopy, download, seg, toast, plural,
    utf8, bytesToB64, b64ToBytes, bytesToHex, hexToBytes, formatBytes,
    get tools() { return tools.slice(); },
    categories: CATS,
  };
})();
