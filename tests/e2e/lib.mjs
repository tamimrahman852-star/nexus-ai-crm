import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

export const BASE = process.env.BASE || "http://localhost:3000";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens a headless Chromium page and collects anything that goes wrong: console errors, crashes, failed or error responses. */
export async function open(viewport = { width: 1280, height: 800 }) {
  const browser = await puppeteer.launch({ args: [...chromium.args, "--no-sandbox"], executablePath: await chromium.executablePath(), headless: "shell", defaultViewport: viewport });
  const page = await browser.newPage();
  const problems = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console.error: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  page.on("requestfailed", (r) => { const u = r.url(); if (!u.includes("fonts.g")) problems.push(`requestfailed: ${u.slice(0, 120)} ${r.failure()?.errorText}`); });
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("favicon")) problems.push(`HTTP ${r.status()}: ${r.url().slice(0, 120)}`); });
  return { browser, page, problems };
}

/** The guest demo is entered with a cookie, exactly as the "Explore live demo" button sets it. */
export async function guest(page) {
  await page.setCookie({ name: "nexus_guest", value: "1", url: BASE });
}

export function makeChecker() {
  let pass = 0, fail = 0;
  const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`); ok ? pass++ : fail++; };
  return { check, summary: (label) => { console.log(`\nRESULT ${label}: ${pass} passed, ${fail} failed`); return fail; } };
}

export const has = (page, text) => page.evaluate((t) => document.body.innerText.includes(t), text);

export async function waitText(page, text, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await has(page, text)) return true; await sleep(100); }
  return false;
}

export async function waitUrl(page, part, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (page.url().includes(part)) return true; await sleep(100); }
  return false;
}

/** A DOM click, fine for plain buttons and links. */
export const clickByText = (page, selector, text) =>
  page.evaluate((sel, t) => { const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(t)); if (el) { el.click(); return true; } return false; }, selector, text);

/** A real mouse click, needed for Radix tabs, selects and menus, which react to pointer events. */
export async function realClickText(page, selector, text) {
  for (const handle of await page.$$(selector)) {
    const t = await handle.evaluate((e) => e.textContent.trim());
    if (t.includes(text)) { await handle.click(); return true; }
  }
  return false;
}
