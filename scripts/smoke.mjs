#!/usr/bin/env node
/**
 * Opens dist/index.html in headless Chrome, visits home and every tool, and fails on
 * JavaScript errors or tool render errors. Run `npm run build` first.
 *   node scripts/smoke.mjs                 all tools
 *   node scripts/smoke.mjs json-formatter  some tools
 *   node scripts/smoke.mjs --shots out/    also save screenshots (add --dark for dark mode)
 *   SMOKE_FILE=other/index.html node scripts/smoke.mjs   test another build
 * Uses the installed Google Chrome (set CHROME_PATH to override).
 */
import puppeteer from "puppeteer-core";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const shotsAt = args.indexOf("--shots");
const shots = shotsAt >= 0 ? resolve(args.splice(shotsAt, 2)[1]) : null;
if (shots) mkdirSync(shots, { recursive: true });

const darkAt = args.indexOf("--dark");
const dark = darkAt >= 0 ? (args.splice(darkAt, 1), true) : false;
const file = resolve(process.env.SMOKE_FILE || "dist/index.html");
if (!existsSync(file)) { console.error("dist/index.html not found: run npm run build"); process.exit(2); }
const url = pathToFileURL(file).href;
const executablePath = process.env.CHROME_PATH || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
].find(existsSync);

const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

await page.goto(url);
await page.waitForSelector("#omnibox");
const ids = args.length ? args : await page.$$eval("[data-tool-link]", (as) => as.map((a) => a.dataset.toolLink));
console.log(`home: ${ids.length} tools`);

let fail = 0;
for (const id of ["", ...ids]) {
  errors.length = 0;
  await page.goto(url + (id ? "#" + id : ""));
  await page.goto(url + (id ? "#" + id : "")); // hash-only navigation does not reload; force a fresh load
  await page.reload();
  if (dark) await page.evaluate(() => document.documentElement.classList.add("dark"));
  await new Promise((r) => setTimeout(r, 250));
  const toolError = await page.$eval("[data-tool-error]", (e) => e.textContent).catch(() => null);
  const problems = [...errors, toolError].filter(Boolean);
  if (problems.length) { fail = 1; console.log(`FAIL ${id || "home"}: ${problems.join(" | ")}`); }
  else console.log(`ok   ${id || "home"}`);
  if (shots) {
    await page.screenshot({ path: `${shots}/${id || "home"}.png`, fullPage: !id ? false : true });
  }
}
if (shots) {
  await page.goto(url); await page.reload();
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.screenshot({ path: `${shots}/home-dark.png` });
}
await browser.close();
process.exit(fail);
