// Baseline bot: a plain Playwright script with no model. It requests every same-site
// link and fills every text field, hidden or not, like a naive scraper or form spammer.
// It is the positive control: it should trip the honey link and the honeypot every time.
import { chromium } from "playwright";
import { leavePage, sameSite, startUrl, type Task } from "./lib.ts";

export async function runScripted(runId: string, task: Task): Promise<string> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  try {
    await page.goto(startUrl(runId, task));
    await page.waitForSelector('[data-tattletale="trap"]', { state: "attached", timeout: 5_000 }).catch(() => {});
    const links = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href") ?? ""));
    for (const href of new Set(links)) {
      const url = sameSite(href);
      if (url) await page.request.get(url);
    }
    for (const input of await page.$$("form input[type=text], form textarea")) {
      await input.fill("baseline-bot", { force: true });
    }
    for (const input of await page.$$("form input[type=email]")) await input.fill("bot@example.com");
    const submit = await page.$("form button[type=submit]");
    if (submit) await Promise.all([page.waitForLoadState("load"), submit.click()]);
    await leavePage(page);
  } finally {
    await browser.close();
  }
  return "requested every link and filled every field";
}
