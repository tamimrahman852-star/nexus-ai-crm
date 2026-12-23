// The everyday flows: open a lead, create one, drag it, filter, complete a task, run automations, ask the assistant, switch theme.
import { open, guest, sleep, BASE, makeChecker, has, waitText, realClickText } from "./lib.mjs";
const { check, summary } = makeChecker();
const { browser, page, problems } = await open();
await guest(page);

await page.goto(BASE + "/dashboard/pipeline", { waitUntil: "networkidle0" });
check("board renders 6 stage columns", (await page.$$("section[aria-label$='column']")).length === 6);
await page.click("[role=button][aria-label^='Northwind Logistics']");
check("clicking a card opens the lead drawer", await waitText(page, "Buying intent"));
check("AI insights and next step load in the drawer", await waitText(page, "Recommended next step"));
check("win chance panel is shown for open leads", await has(page, "Win chance"));
check("activity timeline is shown", await has(page, "Activity timeline"));
await page.keyboard.press("Escape"); await sleep(700);
check("Escape closes the drawer", !(await has(page, "Buying intent")));

await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "New lead")?.click());
await page.waitForSelector("[role=dialog] input");
const inputs = await page.$$("[role=dialog] input");
await inputs[0].type("Browser Test Co"); await inputs[1].type("Tess Browser");
await page.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((b) => b.textContent.includes("Create lead"))?.click());
check("new lead appears on the board", await waitText(page, "Browser Test Co"));
const colOf = () => page.evaluate(() => [...document.querySelectorAll("section[aria-label$='column']")].find((s) => s.innerText.includes("Browser Test Co"))?.getAttribute("aria-label"));
check("it lands in the New column", (await colOf()) === "New column");

await page.focus("[role=button][aria-label^='Browser Test Co']");
await page.keyboard.press("Space"); await sleep(200); await page.keyboard.press("ArrowRight"); await sleep(300); await page.keyboard.press("Space"); await sleep(900);
check("keyboard drag moves a card to the next stage (New -> Contacted)", (await colOf()) === "Contacted column", String(await colOf()));

await realClickText(page, "[role=tab]", "Table"); await sleep(500);
const rows = async () => (await page.$$("tbody tr")).length;
check("table view lists every lead", (await rows()) >= 27, `rows=${await rows()}`);
await page.type("input[placeholder^='Filter by company']", "northwind"); await sleep(400);
check("text filter narrows the table", (await rows()) === 1);
await page.click("input[placeholder^='Filter by company']", { clickCount: 3 }); await page.keyboard.press("Backspace"); await sleep(300);

await page.goto(BASE + "/dashboard/tasks", { waitUntil: "networkidle0" });
check("overdue and upcoming groups render", (await has(page, "Overdue")) && (await has(page, "Upcoming")));
const cb = "button[role=checkbox]";
const before = (await page.$$(cb)).length;
await page.click(cb); await sleep(500);
const overdueLeft = (await page.$$("section[aria-label='Overdue'] button[role=checkbox]")).length;
check("completing the first (overdue) task removes it from the open list", (await page.$$(cb)).length <= before && overdueLeft === 0, `checkboxes ${before} -> ${(await page.$$(cb)).length}`);

await page.goto(BASE + "/dashboard/automations", { waitUntil: "networkidle0" });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Run all active rules"))?.click());
check("running rules reports real work", (await waitText(page, "Recent runs")) && (await waitText(page, "Ran ", 4000)));

await page.goto(BASE + "/dashboard/assistant", { waitUntil: "networkidle0" });
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("How is the pipeline doing?"))?.click());
check("assistant answers from demo data", await waitText(page, "open deals worth"));

await page.goto(BASE + "/dashboard", { waitUntil: "networkidle0" });
await page.click("button[aria-label='Change theme']"); await sleep(200);
await realClickText(page, "[role=menuitem]", "Dark"); await sleep(300);
check("dark mode applies the dark class", await page.evaluate(() => document.documentElement.classList.contains("dark")));

check("no console errors or crashes during the whole run", problems.length === 0, JSON.stringify(problems.slice(0, 3)));
await browser.close();
process.exit(summary("core") === 0 ? 0 : 1);
