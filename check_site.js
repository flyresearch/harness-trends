"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { chromium } = require("playwright-core");
const { originURL } = require("./site/routes");
const { verifyAsset, verifySeries } = require("./publication");
const revisions = require("./page-revisions.json");
const expected = require("./site/data.json");
const live = process.env.CHECK_LIVE === "1";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function read(path) {
  if (!live)
    return fs.readFileSync(
      "dist" + path + (path.endsWith("/") ? "index.html" : ""),
    );
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(originURL + path + "?verify=" + Date.now(), {
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      assert(response.ok, `${path} HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 2)
        throw new Error(path + " " + error.message, { cause: error });
      await delay(1000 * (attempt + 1));
    }
  }
}

function inspect(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const all = (selector) => Array.from(doc.querySelectorAll(selector));
  const graph = JSON.parse(
    doc.querySelector('script[type="application/ld+json"]').textContent,
  )["@graph"];
  return {
    canonical: all('[rel="canonical"]').map((link) =>
      link.getAttribute("href"),
    ),
    languages: all("[hreflang]")
      .map((link) => [link.hreflang, link.getAttribute("href")])
      .sort(),
    entity: graph[0].url,
    heading: all("main h1").length,
    historical: all(".timelinePage tbody .tool")
      .map((link) => link.getAttribute("href").split("/").at(-2))
      .sort(),
    picker: all("[data-pick]")
      .map((button) => button.dataset.pick)
      .sort(),
    directory: all(".directory .tool")
      .map((link) => link.getAttribute("href").split("/").at(-2))
      .sort(),
    scripts: all("script[src]").map((script) => script.getAttribute("src")),
    style: doc.querySelector('[rel="stylesheet"]').getAttribute("href"),
    data: doc.querySelector("[data-source]")?.dataset.source,
  };
}

async function check(page) {
  const sitemap = (await read("/sitemap.xml")).toString();
  const urls = await page.evaluate(
    (xml) =>
      Array.from(
        new DOMParser()
          .parseFromString(xml, "application/xml")
          .querySelectorAll("loc"),
        (node) => node.textContent,
      ),
    sitemap,
  );
  assert.deepEqual(
    urls.sort(),
    Object.keys(revisions)
      .map((path) => originURL + path)
      .sort(),
    "Sitemap differs from published routes",
  );
  const data = JSON.parse(await read("/data.json"));
  assert.deepEqual(data, expected, "Unexpected production snapshot");
  if (live) {
    for (const [day, hours] of [
      [data.date, 72],
      [data.end, 120],
    ]) {
      const age = (Date.now() - Date.parse(day)) / 3600000;
      assert(
        age >= 0 && age <= hours,
        `Snapshot ${day} outside ${hours}h freshness window`,
      );
    }
  }
  const agents = JSON.parse(await read("/dataset/agents.json"));
  const rankings = JSON.parse(await read("/dataset/rankings.json"));
  const names = Object.keys(data.products).sort();
  const slugs = agents.map((a) => a.slug).sort();
  assert.deepEqual(agents.map((a) => a.name).sort(), names);
  assert.deepEqual(rankings.rankings.map((a) => a.slug).sort(), slugs);
  assert.equal(rankings.date, data.date);
  for (const prefix of ["", "/zh"])
    assert.deepEqual(
      urls
        .filter((url) => url.startsWith(originURL + prefix + "/tools/"))
        .map((url) => url.split("/").at(-2))
        .sort(),
      slugs,
    );
  const assets = new Set();
  const charts = new Set();
  async function checkPath(url) {
    const path = new URL(url).pathname;
    const bytes = await read(path);
    if (path === "/" && process.env.EXPECTED_HOME)
      assert.equal(
        digest(bytes),
        process.env.EXPECTED_HOME,
        "Deployment has not reached the homepage",
      );
    const result = await page.evaluate(inspect, bytes.toString());
    const route = path.replace(/^\/zh\//, "/");
    const english = originURL + route;
    assert.deepEqual(result.canonical, [url]);
    assert.equal(result.entity, url);
    assert.equal(result.heading, 1);
    assert.deepEqual(result.languages, [
      ["en", english],
      ["x-default", english],
      ["zh-Hans", originURL + "/zh" + route],
    ]);
    if (route.startsWith("/compare/")) assert.deepEqual(result.picker, slugs);
    if (route === "/" || route.startsWith("/rankings/"))
      assert.deepEqual(result.directory, slugs);
    if (route === "/history/") assert.deepEqual(result.historical, slugs);
    const interactive =
      route === "/" || /^\/(tools|compare|rankings|history)\//.test(route);
    assert.equal(result.scripts.length > 0, interactive);
    assets.add(result.style);
    if (interactive) {
      assets.add(result.data);
      for (const script of result.scripts) assets.add(script);
      if (/^\/(tools|compare)\//.test(route)) {
        const history = result.scripts.find((script) =>
          script.startsWith("/assets/history."),
        );
        assert(history, route);
        charts.add(history);
      }
    }
  }
  for (let i = 0; i < urls.length; i += 4)
    await Promise.all(
      urls.slice(i, i + 4).map((url) =>
        checkPath(url).catch((error) => {
          throw new Error(url + " " + error.message, { cause: error });
        }),
      ),
    );
  const manifest = JSON.parse(await read("/assets/manifest.json"));
  const history = JSON.parse(await read("/dataset/history.json"));
  await verifySeries(read, manifest.series, history, agents, data.date);
  for (const path of assets) {
    assert.match(path, /^\/assets\/[\w-]+\.[a-f0-9]{16}\.(css|js|json)$/);
    const bytes = await read(path);
    verifyAsset(path, bytes);
    if (charts.has(path)) {
      const match = /^const historyFiles=(.*);$/m.exec(bytes.toString());
      assert(match, path);
      assert.deepEqual(JSON.parse(match[1]), manifest.series, path);
    }
    if (path.endsWith(".json")) assert.deepEqual(JSON.parse(bytes), data);
  }
  for (const path of Object.values(manifest.series)) assets.add(path);
  assert.deepEqual([...assets].sort(), manifest.files);
  const summary = `${urls.length} pages, ${names.length} tools, ${assets.size} assets, snapshot ${data.date}, npm through ${data.end}`;
  console.log(summary);
  if (live && process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await check(await browser.newPage());
  } finally {
    await browser.close();
  }
})();
