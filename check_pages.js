"use strict";
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { originURL } = require("./site/routes");

async function check(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  if (!process.env.CHECK_LIVE)
    await page.route("**/*", (route) => {
      const { pathname } = new URL(route.request().url());
      return route.fulfill({
        path: "dist" + pathname + (pathname.endsWith("/") ? "index.html" : ""),
      });
    });
  async function ready() {
    await page.waitForFunction(() =>
      document.querySelector("#csv").href.startsWith("blob:"),
    );
  }
  async function visit(path) {
    await page.goto(originURL + path);
    await ready();
  }
  async function entity() {
    const graph = await page
      .locator('script[type="application/ld+json"]')
      .textContent();
    return JSON.parse(graph)["@graph"][0];
  }
  for (const path of [
    "/zh/rankings/homebrew/",
    "/dataset/",
    "/compare/claude-code-vs-codex/",
  ]) {
    await visit(path + "index.html?tool=agy");
    assert.equal((await entity()).url, originURL + path);
  }
  assert.equal(await page.locator(".picker[open]").count(), 0);
  await visit("/compare/?compare=agy,aider");
  assert.deepEqual(
    (await entity()).mainEntity.itemListElement.map(
      (i) => new URL(i.url).pathname,
    ),
    ["/tools/antigravity-cli/", "/tools/aider/"],
  );
  assert.equal(
    await page.locator('meta[name="robots"]').getAttribute("content"),
    "noindex,follow",
  );
  await page.click("[data-pick=codex]");
  assert.equal((await entity()).mainEntity.numberOfItems, 3);
  await visit("/rankings/npm/");
  await page.click('[data-days="7"]');
  const description = (await entity()).description;
  assert.match(description, /7 days/);
  for (const selector of [
    '[name="description"]',
    '[property="og:description"]',
    '[name="twitter:description"]',
  ])
    assert.equal(
      await page.locator(selector).getAttribute("content"),
      description,
    );
  await page.selectOption("select", "brew");
  await page.waitForURL("**/homebrew/?days=7#rankings");
  await ready();
  await page.click("#lang");
  await page.waitForURL("**/zh/rankings/homebrew/?days=7#rankings");
  await ready();
  await page.selectOption("select", "npm");
  await page.waitForURL("**/zh/rankings/npm/?days=7#rankings");
  await page.reload();
  await ready();
  await page.waitForSelector('[data-days="7"].active');
  await page.click('[data-days="30"]');
  assert.match((await entity()).description, /30 天/);
  assert.equal(await page.locator('[property="og:image"]').count(), 1);
  for (const timeout of [false, true]) {
    if (timeout)
      await page.addInitScript(() => {
        const original = AbortSignal.timeout.bind(AbortSignal);
        AbortSignal.timeout = () => original(500);
      });
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    await page.route(
      "**/data.json",
      async (route) => {
        await gate;
        await route.abort();
      },
      { times: 1 },
    );
    await page.goto(originURL + "/compare/?compare=agy,aider");
    const controls = page.locator("main :is(button,select,input):enabled");
    assert.equal(await controls.count(), 0);
    await page.locator('[data-days="7"]').evaluate((button) => button.click());
    if (!timeout) release();
    await page.waitForSelector("main > [role=alert]");
    release();
    assert.equal(await controls.count(), 0);
    assert.equal(
      await page.locator("#csv").getAttribute("href"),
      "/dataset/latest.csv",
    );
    assert(await page.locator(".comparison tbody tr").count());
  }
  assert.deepEqual(errors, []);
  console.log("Browser regressions passed");
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})();
