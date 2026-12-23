// Phase 5 features: command palette, full lead page, bulk actions, inline editing, filters in the address, saved views, drill-down.
import { open, guest, sleep, BASE, makeChecker, has, waitText, waitUrl, clickByText, realClickText } from "./lib.mjs";
const { check, summary } = makeChecker();
const rowCount = (page) => page.$$eval("tbody tr[data-lead-row]", (r) => r.length);
async function pickOption(page, triggerSel, optionText) { await page.click(triggerSel); await page.waitForSelector("[role=option]"); const ok = await realClickText(page, "[role=option]", optionText); await sleep(500); return ok; }
async function ctrlK(page) { await page.keyboard.down("Control"); await page.keyboard.press("k"); await page.keyboard.up("Control"); }

const { browser, page, problems } = await open();
await guest(page);

// ─────────────── command palette
console.log("— command palette");
await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
await ctrlK(page); await page.waitForSelector("[role=combobox]");
check("Ctrl+K opens the palette", true);
const groups = await page.$$eval("[role=listbox] > li > p", (e) => e.map((x) => x.textContent));
check("empty palette shows actions, recent leads, and pages", groups.includes("Actions") && groups.includes("Leads") && groups.includes("Go to"), groups.join());
await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown");
check("arrow keys move the selection", (await page.$$eval("[role=option]", (o) => o.findIndex((x) => x.getAttribute("aria-selected") === "true"))) === 2);
await page.keyboard.press("Home");
check("Home returns to the first result", (await page.$$eval("[role=option]", (o) => o.findIndex((x) => x.getAttribute("aria-selected") === "true"))) === 0);
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("[role=combobox]"), { timeout: 3000 }).catch(() => {});
check("Escape closes it", (await page.$("[role=combobox]")) === null);
await ctrlK(page); await page.waitForSelector("[role=combobox]"); await page.keyboard.type("north");
await sleep(300);
const first = await page.$eval("[role=option]", (o) => o.textContent);
check("a short search lists the matching lead first", first.includes("Northwind Logistics"), first.slice(0, 60));
await page.keyboard.press("Enter");
check("Enter opens that lead's full page", (await waitUrl(page, "/dashboard/leads/")) && (await waitText(page, "Northwind Logistics")));
await sleep(500);
check("palette closed after choosing", (await page.$("[role=combobox]")) === null);
await ctrlK(page); await page.waitForSelector("[role=combobox]"); await page.keyboard.type("which deals are at risk");
await sleep(300);
check("a real question is offered as 'Ask the assistant', first in the list", (await page.$eval("[role=option]", (o) => o.textContent)).startsWith("Ask the assistant"));
await page.keyboard.press("Enter");
check("it opens the assistant and answers", (await waitUrl(page, "/dashboard/assistant?q=")) && (await waitText(page, "at risk", 10000)));
await ctrlK(page); await page.waitForSelector("[role=combobox]"); await page.keyboard.type("dark");
await sleep(300); await page.keyboard.press("Enter"); await sleep(500);
check("the palette can switch the theme", await page.evaluate(() => document.documentElement.classList.contains("dark")));
await ctrlK(page); await page.waitForSelector("[role=combobox]"); await page.keyboard.type("new lead"); await sleep(300); await page.keyboard.press("Enter");
check("'New lead' opens the pipeline with the form already open", (await waitUrl(page, "pipeline?new=1")) && (await page.waitForSelector("[role=dialog] input", { timeout: 5000 }).then(() => true).catch(() => false)));
await page.keyboard.press("Escape");

// ─────────────── lead page
console.log("\n— lead page");
await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
await page.click("[role=button][aria-label^='Helix Biotech']");
await waitText(page, "Open full page");
await clickByText(page, "a", "Open full page");
check("the drawer links to the full page", (await waitUrl(page, "/dashboard/leads/")) && (await waitText(page, "Helix Biotech")));
check("overview tab: details and AI insights", (await waitText(page, "Details")) && (await waitText(page, "Buying intent")) && (await has(page, "Marcus Webb")));
const tab = async (name) => { await realClickText(page, "[role=tab]", name); await sleep(500); };
await tab("Activity"); check("activity tab: timeline", await has(page, "Activity timeline"));
await tab("Email"); check("email tab: outreach composer", await has(page, "Outreach email"));
await tab("Tasks"); check("tasks tab: add-task form", await has(page, "Add task"));
await tab("Notes and lookup"); check("tools tab: meeting notes", await has(page, "Meeting notes"));
await page.goto(BASE + "/dashboard/leads/not-a-real-id", { waitUntil: "networkidle0" });
check("an unknown lead shows a friendly not-found page", await has(page, "Lead not found"));

await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
await clickByText(page, "button", "New lead");
await page.waitForSelector("[role=dialog] input");
const fields = await page.$$("[role=dialog] input"); await fields[0].type("Undo Test Co"); await fields[1].type("Una Do");
await clickByText(page, "[role=dialog] button", "Create lead");
await waitText(page, "Undo Test Co"); await sleep(500);
await page.click("[role=button][aria-label^='Undo Test Co']"); await waitText(page, "Open full page");
await clickByText(page, "a", "Open full page");
await waitUrl(page, "/dashboard/leads/");
await clickByText(page, "button", "Delete"); await page.waitForSelector("[role=dialog]");
await page.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((b) => b.textContent.trim() === "Delete")?.click());
check("deleting a lead returns to the pipeline with an Undo offer", (await waitUrl(page, "/dashboard/pipeline")) && (await waitText(page, "Undo Test Co deleted")));
check("the lead is gone from the board", !(await page.evaluate(() => document.querySelector("[role=button][aria-label^='Undo Test Co']") !== null)));
await clickByText(page, "[data-sonner-toast] button", "Undo"); await sleep(800);
check("Undo brings the lead back", await page.evaluate(() => document.querySelector("[role=button][aria-label^='Undo Test Co']") !== null));

// ─────────────── table: selection, bulk actions, inline edit
console.log("\n— table, bulk actions, inline edit");
await page.goto(BASE + "/dashboard/pipeline?view=table", { waitUntil: "networkidle0" });
const total = await rowCount(page);
check("?view=table opens the table directly", total >= 26, `rows=${total}`);
await page.click("input[aria-label='Select all leads shown']"); await sleep(300);
check("select all counts every row", await has(page, `${total} selected`));
await page.click("input[aria-label='Select all leads shown']"); await sleep(300);
await page.click("input[aria-label='Select Northwind Logistics']"); await page.click("input[aria-label='Select Helix Biotech']"); await sleep(300);
check("bulk toolbar appears with the count", await has(page, "2 selected"));
check("a bulk priority change works", (await pickOption(page, "[aria-label='Set priority for selected leads']", "Low")) && (await waitText(page, "Priority set to Low: 2 leads updated")));
const prios = await page.$$eval("tbody tr[data-lead-row]", (rs) => Object.fromEntries(rs.map((r) => [r.dataset.leadRow, r.querySelector("[aria-label^='Priority for']")?.textContent.trim()])));
check("both rows now show Low", prios["Northwind Logistics"] === "Low" && prios["Helix Biotech"] === "Low");
check("bulk move to a stage works", (await pickOption(page, "[aria-label='Move selected leads to a stage']", "Contacted")) && (await waitText(page, "Moved to Contacted: 2 leads updated")));
await page.click("input[aria-label='Select Lumen Analytics']"); await page.click("input[aria-label='Select Vertex Cloudworks']"); await sleep(200);
const beforeDelete = await rowCount(page);
await page.evaluate(() => [...document.querySelectorAll("[role=toolbar] button")].find((b) => b.textContent.includes("Delete"))?.click());
await page.waitForSelector("[role=dialog]");
await page.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((b) => b.textContent.trim() === "Delete")?.click());
await sleep(1200);
check("bulk delete removes the selected leads", (await rowCount(page)) < beforeDelete);
await clickByText(page, "[data-sonner-toast] button", "Undo"); await sleep(1000);
check("Undo restores them", (await rowCount(page)) === beforeDelete);

await page.goto(BASE + "/dashboard/pipeline?view=table", { waitUntil: "networkidle0" });
check("inline stage change", (await pickOption(page, "[aria-label='Stage for Orbit Financial']", "Won")) && (await page.$eval("[aria-label='Stage for Orbit Financial']", (e) => e.textContent.trim())) === "Won");
const money = "button[aria-label^='Deal value for Stratus Energy']";
await page.click(money); await page.waitForSelector("input[aria-label='Deal value for Stratus Energy']");
await page.keyboard.type("12345"); await page.keyboard.press("Enter"); await sleep(700);
check("inline deal-value edit replaces the old value and saves on Enter", (await page.$eval(money, (e) => e.textContent.trim())).includes("12,345"));
await page.click(money); await page.waitForSelector("input[aria-label='Deal value for Stratus Energy']");
await page.keyboard.type("999"); await page.keyboard.press("Escape"); await sleep(400);
check("Escape cancels an inline edit", (await page.$eval(money, (e) => e.textContent.trim())).includes("12,345"));
check("editing a cell does not open the drawer", !(await has(page, "Buying intent")));

// ─────────────── filters in the address, saved views
console.log("\n— filters in the address, saved views");
await page.goto(BASE + "/dashboard/pipeline?priority=High&view=table", { waitUntil: "networkidle0" });
const highRows = await page.$$eval("tbody tr[data-lead-row]", (rs) => rs.map((r) => r.querySelector("[aria-label^='Priority for']")?.textContent.trim()));
check("?priority=High filters the table", highRows.length > 0 && highRows.length < total && highRows.every((p) => p === "High"), `${highRows.length} rows`);
await page.goto(BASE + "/dashboard/pipeline?minScore=80&view=table", { waitUntil: "networkidle0" });
const scores = await page.$$eval("tbody tr[data-lead-row]", (rs) => rs.map((r) => Number(r.querySelectorAll("td")[8]?.textContent.trim())));
check("?minScore=80 shows only strong leads, with a removable chip", scores.length > 0 && scores.every((n) => n >= 80) && (await has(page, "AI score 80+")), scores.join(","));
await page.goto(BASE + "/dashboard/pipeline?idle=1&view=table", { waitUntil: "networkidle0" });
const idleRows = await rowCount(page);
check("?idle=1 shows only quiet open deals", idleRows > 0 && idleRows < total, `rows=${idleRows}`);
await page.goto(BASE + "/dashboard/pipeline?priority=%3Cscript%3E&view=zzz&minScore=abc&assignee=%27%3B--&stage=Nope", { waitUntil: "networkidle0" });
check("garbage in the address is ignored, not an error", (await has(page, "Pipeline")) && (await page.$$("section[aria-label$='column']")).length === 6);
await page.goto(BASE + "/dashboard/pipeline?view=table", { waitUntil: "networkidle0" });
await clickByText(page, "button", "Views"); await page.waitForSelector("[role=menuitem]");
await realClickText(page, "[role=menuitem]", "Going quiet");
check("a quick view applies its filters to the address and table", (await waitUrl(page, "idle=1")) && (await rowCount(page)) === idleRows);
await page.goto(BASE + "/dashboard/pipeline?priority=High&view=table", { waitUntil: "networkidle0" });
await realClickText(page, "button", "Views"); await page.waitForSelector("[role=menuitem]");
await realClickText(page, "[role=menuitem]", "Save the current view");
await page.waitForSelector("#view-name"); await page.type("#view-name", "My high list");
await clickByText(page, "[role=dialog] button", "Save view");
await waitText(page, "Saved the view");
await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
await realClickText(page, "button", "Views"); await page.waitForSelector("[role=menuitem]");
check("the saved view survives a reload", await has(page, "My high list"));
await realClickText(page, "[role=menuitem]", "My high list");
check("choosing it restores the filters", await waitUrl(page, "priority=High"));
await realClickText(page, "button", "Views"); await page.waitForSelector("[role=menuitem]");
await page.click("button[aria-label='Remove the view My high list']"); await sleep(400);
await page.keyboard.press("Escape");
await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
await realClickText(page, "button", "Views"); await page.waitForSelector("[role=menuitem]");
check("a saved view can be removed", !(await has(page, "My high list")));
await page.keyboard.press("Escape");

// ─────────────── drill-down
console.log("\n— drill-down from the overview");
await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
await page.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.getAttribute("aria-label")?.startsWith("High-intent AI leads"))?.click());
check("a KPI card opens the leads behind it", (await waitUrl(page, "minScore=80")) && (await waitText(page, "AI score 80+")));
await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
await page.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.trim().startsWith("Referral"))?.click());
check("a source chip opens that source's leads", await waitUrl(page, "source=Referral"));
await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" }); await sleep(800);
const bar = await page.$(".recharts-bar-rectangle");
if (bar) await bar.click();
check("clicking a chart bar drills into that source", bar !== null && (await waitUrl(page, "source=")), page.url());

check("no console errors or crashes", problems.length === 0, JSON.stringify(problems.slice(0, 3)));
await browser.close();
process.exit(summary("features") === 0 ? 0 : 1);
