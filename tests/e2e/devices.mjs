// Phones, the installable app (offline page, service worker, icons), and Bangla.
import { open, guest, sleep, BASE, makeChecker, has, waitText, realClickText } from "./lib.mjs";
const { check, summary } = makeChecker();
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

console.log("— mobile (390 x 844)");
{
  const { browser, page, problems } = await open({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await guest(page);
  await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
  const nav = await page.$("nav[aria-label='Main']");
  const box = nav && (await nav.boundingBox());
  check("a bottom navigation bar is shown on phones, pinned to the bottom", !!box && Math.abs(box.y + box.height - 844) < 2, JSON.stringify(box));
  check("it has 4 destinations plus More", (await page.$$eval("nav[aria-label='Main'] > *", (e) => e.length)) === 5);
  check("the desktop sidebar is hidden on phones", await page.$eval("aside", (a) => getComputedStyle(a).display === "none"));
  await realClickText(page, "nav[aria-label='Main'] a", "Pipeline"); await sleep(1200);
  check("tapping a tab navigates", page.url().includes("/dashboard/pipeline"));
  check("the active tab is marked", (await page.$eval("nav[aria-label='Main'] a[aria-current='page']", (a) => a.textContent.trim())) === "Pipeline");
  await realClickText(page, "nav[aria-label='Main'] button", "More"); await page.waitForSelector("[role=dialog]");
  check("More opens the full menu", (await has(page, "Integrations")) && (await has(page, "Team")));
  await page.keyboard.press("Escape"); await sleep(700);
  for (const path of ["/", "/login", "/dashboard", "/dashboard/pipeline", "/dashboard/pipeline?view=table", "/dashboard/tasks", "/dashboard/assistant", "/dashboard/team", "/dashboard/automations", "/dashboard/integrations"]) {
    await page.goto(BASE + path, { waitUntil: "networkidle0" }); await sleep(300);
    check(`no sideways scrolling at ${path}`, !(await overflow(page)));
  }
  await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
  await page.click("[role=button][aria-label^='Northwind Logistics']"); await waitText(page, "Buying intent");
  await page.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("Open full page"))?.click());
  await page.waitForFunction(() => location.pathname.startsWith("/dashboard/leads/"), { timeout: 8000 }); await sleep(800);
  check("the full lead page fits a phone", !(await overflow(page)) && (await has(page, "Northwind Logistics")));
  check("no console errors on mobile", problems.length === 0, JSON.stringify(problems.slice(0, 2)));
  await browser.close();
}

console.log("\n— installable app (PWA)");
{
  const { browser, page } = await open();
  await guest(page);
  await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
  check("the page links to a manifest", await page.evaluate(() => !!document.querySelector("link[rel=manifest]")));
  const manifest = await page.evaluate(async () => { const r = await fetch("/manifest.webmanifest"); return { ok: r.ok, json: await r.json() }; });
  check("the manifest is valid with the required fields", manifest.ok && manifest.json.name === "NexusAI CRM" && manifest.json.start_url === "/dashboard" && manifest.json.display === "standalone" && manifest.json.icons.length >= 3);
  const icons = await page.evaluate(async (list) => Promise.all(list.map(async (i) => { const r = await fetch(i.src); const bmp = await createImageBitmap(await r.blob()); return { type: r.headers.get("content-type"), w: bmp.width, h: bmp.height, want: i.sizes, purpose: i.purpose }; })), manifest.json.icons);
  check("every icon is a real PNG at its declared size", icons.every((i) => i.type === "image/png" && `${i.w}x${i.h}` === i.want), icons.map((i) => `${i.w}x${i.h}`).join(","));
  check("a maskable icon is provided for Android", icons.some((i) => i.purpose === "maskable"));
  check("the apple touch icon exists", await page.evaluate(async () => { const l = document.querySelector("link[rel='apple-touch-icon']"); if (!l) return false; const r = await fetch(l.href); return r.ok && r.headers.get("content-type") === "image/png"; }));
  const state = await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state);
  check("the service worker registers and activates", state === "activated", String(state));
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  const cached = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) out.push(new URL(r.url).pathname); } return out; });
  check("only public static files and the offline page are cached", cached.includes("/offline") && cached.every((p) => p === "/offline" || p.startsWith("/_next/static/") || p.startsWith("/pwa-icon/")), `${cached.length} entries`);
  check("no page, API answer, or lead data is ever cached", !cached.some((p) => p.startsWith("/dashboard") || p.startsWith("/api")));
  await page.setOfflineMode(true);
  await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
  check("offline: a friendly offline page is shown instead of a browser error", await waitText(page, "You are offline", 5000));
  check("the offline page has a retry button", await has(page, "Try again"));
  await page.setOfflineMode(false);
  await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
  check("back online: the real page loads again", (await has(page, "Pipeline")) && !(await has(page, "You are offline")));
  check("unknown icon sizes are refused", (await page.evaluate(async () => (await fetch("/pwa-icon/999")).status)) === 404);
  await browser.close();
}

console.log("\n— Bangla");
{
  const { browser, page, problems } = await open();
  await guest(page);
  await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
  check("starts in English", (await page.evaluate(() => document.documentElement.lang)) === "en" && (await has(page, "Executive overview")));
  await page.click("button[aria-label*='Bangla']");
  await page.waitForFunction(() => document.documentElement.lang === "bn", { timeout: 8000 }).catch(() => {});
  await sleep(800);
  check("the language switch sets <html lang='bn'>", (await page.evaluate(() => document.documentElement.lang)) === "bn");
  check("headings are in Bangla", await has(page, "এক্সিকিউটিভ ওভারভিউ"));
  check("navigation is in Bangla", (await has(page, "পাইপলাইন")) && (await has(page, "কাজ")) && (await has(page, "সহকারী")));
  check("KPI cards are in Bangla", (await has(page, "মোট পাইপলাইন মূল্য")) && (await has(page, "জেতার হার")));
  await page.reload({ waitUntil: "networkidle0" });
  check("the choice survives a reload (cookie)", (await page.evaluate(() => document.documentElement.lang)) === "bn" && (await has(page, "এক্সিকিউটিভ ওভারভিউ")));
  await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
  check("pipeline: buttons, filters and columns are translated", (await has(page, "নতুন লিড")) && (await has(page, "ভিউ")) && (await page.$$("section[aria-label$='কলাম']")).length === 6);
  check("stage names are translated, data is not", (await has(page, "যোগাযোগ হয়েছে")) && (await has(page, "Northwind Logistics")));
  await page.goto(BASE + "/dashboard/pipeline?view=table", { waitUntil: "networkidle0" });
  check("table headers are translated", (await has(page, "ডিল মূল্য")) && (await has(page, "জেতার সম্ভাবনা")));
  await page.goto(BASE + "/dashboard/tasks", { waitUntil: "networkidle0" });
  check("tasks page is translated", (await has(page, "নতুন কাজ")) && (await has(page, "মেয়াদোত্তীর্ণ")));
  await page.goto(BASE + "/dashboard/assistant", { waitUntil: "networkidle0" });
  check("assistant page is translated, with the language note", (await has(page, "আপনি কী জানতে চান?")) && (await has(page, "ইংরেজি প্রশ্ন")));
  await clickByTextLocal(page, "পাইপলাইন কেমন চলছে?");
  check("a Bangla suggestion still gets an answer (it sends the English question)", await waitText(page, "open deals", 10000));
  await page.keyboard.down("Control"); await page.keyboard.press("k"); await page.keyboard.up("Control"); await page.waitForSelector("[role=combobox]");
  check("the command palette is translated", (await page.$eval("[role=combobox]", (e) => e.placeholder)).includes("লিড খুঁজুন"));
  await page.keyboard.press("Escape"); await sleep(800);
  await page.goto(BASE + "/login", { waitUntil: "networkidle0" });
  check("the login page is translated", (await has(page, "আবার স্বাগতম")) && (await has(page, "পাসওয়ার্ড")));
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  check("the landing page hero is translated", await has(page, "কে কিনতে প্রস্তুত"));
  await page.click("button[aria-label='Switch to English']");
  await page.waitForFunction(() => document.documentElement.lang === "en", { timeout: 8000 }).catch(() => {});
  await sleep(600);
  check("switching back to English works", (await page.evaluate(() => document.documentElement.lang)) === "en" && (await has(page, "Your pipeline, ranked")));
  check("no console errors while switching languages", problems.length === 0, JSON.stringify(problems.slice(0, 2)));
  await browser.close();
}
function clickByTextLocal(page, text) { return page.evaluate((t) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(t))?.click(), text); }
process.exit(summary("devices") === 0 ? 0 : 1);
