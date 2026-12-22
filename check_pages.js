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
    await page.waitForFunction(
      () =>
        !document.querySelector("script[src]") ||
        (typeof snapshot !== "undefined" && snapshot === null),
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
  for (const path of ["/", "/zh/"]) {
    await visit(path);
    const [before, after] = await page.evaluate(async () => {
      const html = await (await fetch(location.href)).text();
      const points = (doc) =>
        Array.from(doc.querySelectorAll(".top-index polyline"), (line) =>
          line.getAttribute("points"),
        );
      return [
        points(new DOMParser().parseFromString(html, "text/html")),
        points(document),
      ];
    });
    assert.deepEqual(after, before, path);
  }
  for (const initial of ["codex", "gemini-cli,codex"]) {
    await visit("/compare/?compare=" + initial);
    if (!(await page.locator(".picker").evaluate((el) => el.open)))
      await page.click(".picker summary");
    await page.click("[data-pick=claude-code]");
    const comparison = async () => ({
      heading: await page.locator("h1").innerText(),
      legend: await page.locator(".legend a").allTextContents(),
      items: (await entity()).mainEntity.itemListElement,
    });
    const shared = await comparison();
    assert.match(page.url(), /\/compare\/claude-code-vs-codex/);
    await page.reload();
    await ready();
    assert.deepEqual(await comparison(), shared);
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
  await visit("/compare/?compare=invalid-id");
  assert.equal(await page.locator(".comparison").count(), 0);
  assert.equal((await entity()).mainEntity, undefined);
  await page.waitForSelector(".findings[role=alert]");
  await page.click("[data-pick=codex]");
  assert.equal((await entity()).mainEntity.numberOfItems, 1);
  await visit("/zh/compare/?compare=agy,invalid-id");
  assert.equal((await entity()).mainEntity.numberOfItems, 1);
  await page.waitForSelector(".findings[role=alert]");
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
  await page.fill("#picker-search", "AGY");
  assert.equal(await page.locator("[data-pick]:visible").count(), 1);
  await page.click("[data-pick=antigravity-cli]");
  assert.equal(await page.inputValue("#picker-search"), "AGY");
  assert(await page.locator("[data-pick=antigravity-cli]:focus").count());
  await page.fill("#picker-search", "");
  for (let i = 0; i < 4; i++)
    await page.locator("[data-pick][aria-pressed=false]").first().click();
  assert.equal(await page.locator("[data-pick]:enabled").count(), 6);
  await page.fill("#picker-search", "unknown-command");
  assert.equal(await page.locator("[data-pick]:visible").count(), 0);
  await page.fill("#picker-search", "");
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  const chart = page.locator("#chart");
  await chart.press("Home");
  assert.equal(await chart.getAttribute("aria-valuenow"), "0");
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await chart.press("ArrowRight");
  assert.equal(await chart.getAttribute("aria-valuenow"), "1");
  await chart.press("End");
  assert.equal(await chart.getAttribute("aria-valuenow"), "29");
  await chart.press("Escape");
  assert(await chart.locator("aside").isHidden());
  async function checkSticky(selector) {
    assert(
      await page
        .locator(selector)
        .first()
        .evaluate((cell) => {
          const table = cell.closest(".table");
          table.scrollLeft = table.scrollWidth;
          return (
            table.scrollLeft > 0 &&
            Math.abs(
              cell.getBoundingClientRect().left -
                table.getBoundingClientRect().left,
            ) < 2
          );
        }),
      selector,
    );
  }
  await checkSticky(".comparison tbody th");
  await visit("/rankings/");
  await checkSticky("td.agent");
  await visit("/rankings/npm/");
  await page.setViewportSize({ width: 1280, height: 720 });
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
  await page.fill("input", "codex");
  await page.click('[data-sort="agent"]');
  await page.click('[data-days="90"]');
  await page.reload();
  await ready();
  assert.equal(await page.inputValue("input"), "codex");
  assert.equal(
    await page.locator("th.agent").getAttribute("aria-sort"),
    "ascending",
  );
  assert.equal(await page.locator("tbody tr").count(), 1);
  await visit("/");
  await page.selectOption("#channel", "brew");
  await page.reload();
  await ready();
  assert.equal(new URL(page.url()).pathname, "/");
  assert.equal(await page.inputValue("#channel"), "brew");
  await visit("/rankings/");
  const scores = await page.evaluate(() =>
    fetch("/dataset/rankings.json").then((r) => r.json()),
  );
  for (const limit of [2, 3]) {
    await page.selectOption("#coverage", String(limit));
    const expected = scores.rankings.filter((r) => r.coverage >= limit);
    assert.deepEqual(
      await page.locator("tbody .rank").allTextContents(),
      expected.map((r) => String(r.rank)),
    );
  }
  await visit("/tools/antigravity-cli/");
  await page.click(".sensitivity summary");
  const agy = scores.rankings.find((r) => r.slug === "antigravity-cli");
  assert.deepEqual(
    await page.locator(".sensitivity b").allTextContents(),
    [agy.score_fill_0, agy.score, agy.score_fill_100].map((s) => s.toFixed(1)),
  );
  await visit("/zh/dataset/");
  await page.waitForSelector("#quality");
  await visit("/history/");
  const notes = await page.evaluate(() => {
    const dates = {
      baseline: "2026-12-19",
      baselineEnd: "2026-12-17",
      end: "2026-12-20",
    };
    return ["2026-12-17", "2026-12-19"].map((closingEnd) =>
      npmWindowNote({ ...dates, closingEnd }),
    );
  });
  assert.match(notes[0], /2026-12-17 .*lag in days: 3.*Same cutoff/);
  assert.match(notes[1], /Cutoff shift in days: 2/);
  const historyDate = await page.inputValue('select[name="to"]');
  const itemList = (await entity()).mainEntity;
  assert.equal(itemList.numberOfItems, await page.locator("tbody tr").count());
  await page.selectOption('select[name="from"]', "");
  await page.click(".date-range button");
  await page.waitForURL("**/history/?from=&to=" + historyDate);
  await ready();
  assert.equal((await entity()).temporalCoverage, historyDate);
  assert.match((await entity()).abstract, /npm UTC/);
  await page.click("#lang");
  await page.waitForURL("**/zh/history/?from=&to=" + historyDate);
  await ready();
  assert.equal(
    (await entity()).mainEntity.numberOfItems,
    itemList.numberOfItems,
  );
  await visit("/zh/history/?from=unknown");
  await page.waitForSelector(".timelinePage [role=alert]");
  await visit("/reports/");
  assert.equal((await entity())["@type"], "CollectionPage");
  assert.equal(await page.locator(".reportsPage table").count(), 2);
  await page.click("#lang");
  await page.waitForURL("**/zh/reports/");
  await ready();
  assert.equal((await entity()).hasPart.length, 2);
  await visit("/?compare=gemini-cli,codex,claude-code&days=7");
  await page.waitForURL(
    "**/compare/claude-code-vs-codex-vs-gemini-cli/?days=7",
  );
  await ready();
  assert.equal((await entity()).mainEntity.numberOfItems, 3);
  assert.equal(await page.locator(".picker[open]").count(), 0);
  await page.click('[data-days="90"]');
  assert.match((await entity()).hasPart[1].acceptedAnswer.text, /90 days/);
  await page.click(".picker summary");
  await page.click("[data-pick=gemini-cli]");
  await page.waitForURL("**/compare/claude-code-vs-codex/?days=90");
  await ready();
  assert.equal((await entity()).mainEntity.numberOfItems, 2);
  await visit("/tools/antigravity-cli/");
  const questions = (await entity()).hasPart;
  assert(
    questions.some((q) => q.acceptedAnswer.text.includes("antigravity-cli")),
  );
  for (const q of questions) {
    assert(q.acceptedAnswer.citation.startsWith("https://"));
    assert(
      (await page.locator("main").innerText()).includes(q.acceptedAnswer.text),
    );
  }
  for (const timeout of [false, true]) {
    if (timeout)
      await page.addInitScript(() => {
        const original = AbortSignal.timeout.bind(AbortSignal);
        AbortSignal.timeout = () => original(500);
      });
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    await page.route(
      /\/data(?:\.[a-f0-9]+)?\.json$/,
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
