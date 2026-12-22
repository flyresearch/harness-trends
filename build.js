"use strict";
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { buildReports } = require("./reports");
const { qualityReport } = require("./quality");
const { buildHistory } = require("./history");
const {
  checkLinks,
  pageRevision,
  publish,
  retainAssets,
} = require("./publication");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const {
  originURL,
  publicPaths,
  readRoute,
  featuredPairs,
  localized,
} = require("./site/routes");
const { toolSlug } = require("./site/brief");
const data = require("./site/data.json");
const slugs = Object.keys(data.products).map(toolSlug);
async function generate(output) {
  const previous = fs.existsSync("page-revisions.json")
    ? JSON.parse(fs.readFileSync("page-revisions.json"))
    : {};
  const revisions = {};
  const today = new Date().toISOString().slice(0, 10);

  function write(file, content) {
    const target = path.join(output, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }

  function writeDatasets(files) {
    for (const [file, value] of Object.entries(files)) {
      write(
        "dataset/" + file,
        file.endsWith(".csv") ? value : JSON.stringify(value, null, 1) + "\n",
      );
    }
  }
  fs.cpSync("site", output, { recursive: true });
  const {
    history,
    dates,
    previous: priorSnapshot,
    catalog,
  } = buildHistory(fs.readFileSync("site/data.json"), write);
  const quality = qualityReport(data, priorSnapshot, dates);
  write("dataset/quality.json", JSON.stringify(quality, null, 1) + "\n");
  if (quality.missing.length)
    console.warn(
      "::warning::Missing UTC snapshots: " + quality.missing.join(", "),
    );
  for (const issue of quality.issues)
    console.warn("::warning::" + JSON.stringify(issue));
  const reports = buildReports(data, dates, (day) =>
    JSON.parse(fs.readFileSync(path.join(output, "dataset", day + ".json"))),
  );
  const paths = publicPaths(slugs, dates, reports.keys());
  const template = fs.readFileSync("site/index.html", "utf8");
  write(
    "history.js",
    "const indexHistory = " +
      JSON.stringify(history) +
      ";\nconst archiveDates = " +
      JSON.stringify(dates) +
      ";\nconst dataQuality=" +
      JSON.stringify(quality) +
      ";\n",
  );

  const digest = (value) => createHash("sha256").update(value).digest("hex");
  const currentAssets = new Set();
  function asset(file, content = fs.readFileSync(path.join(output, file))) {
    const name =
      "/assets/" + file.replace(".", "." + digest(content).slice(0, 16) + ".");
    currentAssets.add(name);
    write(name, content);
    return name;
  }
  const bundle = ["metrics", "brief", "routes", "content", "metadata", "app"]
    .map((name) => fs.readFileSync("site/" + name + ".js", "utf8"))
    .join("\n;\n");
  const assets = {
    "/style.css": asset("style.css"),
    "/app.js": asset("app.js", bundle),
    data: asset("data.json", JSON.stringify(data)),
  };

  // Only the two baseline days require source and coverage checks.
  const baselines = Object.fromEntries(
    Object.entries(history).filter(([day]) =>
      [7, 30].includes((Date.parse(data.date) - Date.parse(day)) / 86400000),
    ),
  );
  const series = {};
  for (const name of Object.keys(data.products)) {
    const points = Object.entries(history)
      .filter(([day, items]) => !baselines[day] && items[name])
      .map(([day, items]) => {
        const { rank, score, stale } = items[name];
        return [day, rank, score, stale];
      });
    if (points.length)
      series[toolSlug(name)] = asset(
        toolSlug(name) + ".json",
        JSON.stringify(points),
      );
  }
  const homeHistory = { ...baselines };
  const variants = new Map();
  function pageAssets(route) {
    const { query } = readRoute(route, "");
    const channel = query.get("channel");
    if (route === "/history/") {
      if (!variants.has(route))
        variants.set(route, {
          ...assets,
          "/timeline.js": asset("timeline.js"),
          "/history.js": asset(
            "history.js",
            "const indexHistory={};\nconst archiveDates=" +
              JSON.stringify(dates) +
              ";\n",
          ),
        });
      return variants.get(route);
    }
    const needsChanges = !channel || ["overall", "momentum"].includes(channel);
    const charts = query.has("compare") || query.has("tool");
    const kind =
      route === "/"
        ? "home"
        : charts
          ? "charts"
          : needsChanges
            ? "changes"
            : "channels";
    if (!variants.has(kind)) {
      const source =
        [
          "const indexHistory=" +
            JSON.stringify(
              kind === "home" ? homeHistory : needsChanges ? baselines : {},
            ),
          "const historyFiles=" + JSON.stringify(charts ? series : {}),
          "const dataQuality=" + JSON.stringify(quality),
        ].join(";\n") + ";\n";
      variants.set(kind, {
        ...assets,
        "/history.js": asset("history.js", source),
      });
    }
    return variants.get(kind);
  }

  const historyScope =
    "HTI charts and history.json cover the latest snapshot date and the preceding 90 calendar days where available. /history/ covers all archived dates. Rankings use the current HTI formula with each UTC day’s final snapshot and catalog. versions.json records the original versions and npm cutoffs. Reports use the closing catalog and require npm coverage for both periods.";
  function exportFiles({ catalog, historyScope }) {
    const ranked = indexRows.map(
      ({
        tool,
        zero,
        hundred,
        rank,
        score,
        coverage,
        distribution,
        community,
        ecosystem,
        week,
        month,
        weekIssue,
        monthIssue,
        stale,
      }) => ({
        name: tool.name,
        slug: tool.slug,
        rank,
        score,
        coverage,
        distribution,
        community,
        ecosystem,
        score_fill_0: zero.score,
        rank_fill_0: zero.rank,
        score_fill_100: hundred.score,
        rank_fill_100: hundred.rank,
        rank_change_7d: week,
        rank_change_30d: month,
        issue_7d: weekIssue,
        issue_30d: monthIssue,
        ...npmWindows(),
        stale,
      }),
    );
    const agents = rows.map(({ name, slug, ...sources }) => ({
      name,
      slug,
      project: projectIdentity({ slug, ...sources }),
      command: commands[slug] || null,
      channels: Object.fromEntries(
        Object.entries(sources).map(([key, { id, url }]) => [key, { id, url }]),
      ),
    }));
    const today = Object.fromEntries(
      indexRows.map(
        ({ tool, rank, score, coverage, channelSet, sourceIds, stale }) => [
          tool.name,
          {
            rank,
            score,
            coverage,
            channelSet,
            sourceIds,
            stale,
            npmEnd: data.end,
          },
        ],
      ),
    );
    return {
      "latest.json": data,
      "latest.csv": csv.join("\r\n"),
      "agents.json": agents,
      "rankings.json": {
        date: data.date,
        version: htiVersion,
        catalog,
        rankings: ranked,
      },
      "rankings.csv": [
        Object.keys(ranked[0]),
        ...ranked.map((row) => Object.values(row)),
      ].join("\r\n"),
      "history.json": { ...snapshots, [data.date]: today },
      "methodology.json": {
        version: htiVersion,
        history: historyScope,
        sensitivity:
          "Re-rank the full catalog with all missing dimensions set to 0 or 100. Official scores use 50.",
        versions: originURL + "/dataset/versions.json",
        weights: { distribution: 0.6, community: 0.2, ecosystem: 0.2 },
        percentile: "100 * (N - midrank) / (N - 1)",
        singleton: 50,
        missing: 50,
        distribution:
          "max(npm 30d, Homebrew 30d, PyPI last month) by percentile",
        community: "GitHub stars",
        ecosystem: "VS Code installs",
        changes:
          "Exact UTC dates, fresh observations and matching channel and source identifiers",
        url: originURL + "/methodology/",
      },
    };
  }

  // Runs inside the same browser context as the interactive dashboard.
  function serializePage(assets) {
    const title = document.title;
    const heading = $('meta[property="og:image:alt"]').content;
    const description = $('meta[name="description"]').content;
    const content = main.cloneNode(true);
    content
      .querySelectorAll(
        ".eyebrow, [role=alert], #area, #chart, svg[aria-hidden]",
      )
      .forEach((el) => el.remove());
    const revisionText = JSON.stringify([
      title,
      description,
      content.innerHTML,
      $('script[type="application/ld+json"]').textContent,
    ]);
    if (main.classList.contains("toolPage")) {
      const entity = JSON.parse(
        $('script[type="application/ld+json"]').textContent,
      )["@graph"][0].mainEntity;
      if (!entity.url?.startsWith("https://"))
        throw new Error("Missing project URL for " + title);
    }
    const path = readRoute(location.pathname, location.search).path;
    function verifyRoster(label, actual, expected) {
      const key = (items) => JSON.stringify(items.slice().sort());
      if (key(actual) !== key(expected))
        throw new Error(
          "Catalog mismatch in " + label + " at " + location.pathname,
        );
    }
    const all = rows.map((tool) => tool.slug);
    if (path === "/history/")
      verifyRoster(
        "historical rankings",
        Array.from(main.querySelectorAll("tbody .tool"), (a) =>
          a.pathname.split("/").at(-2),
        ),
        all,
      );
    if (path === "/compare/")
      verifyRoster(
        "picker",
        Array.from(main.querySelectorAll("[data-pick]"), (b) => b.dataset.pick),
        all,
      );
    if ($("#rankings")) {
      const links = (selector) =>
        Array.from(main.querySelectorAll(selector), (a) =>
          a.pathname.split("/").at(-2),
        );
      verifyRoster("directory", links(".directory .tool"), all);
      const expected =
        metric === "momentum"
          ? momentum(indexRows).map((r) => r.tool.slug)
          : rows
              .filter((tool) => metric === "overall" || tool[metric])
              .map((tool) => tool.slug);
      verifyRoster("leaderboard", links("#rankings tbody .tool"), expected);
    }
    for (const control of main.querySelectorAll("button,input,select"))
      control.disabled = true;
    const slider = main.querySelector('[role="slider"]');
    if (slider) {
      slider.tabIndex = -1;
      slider.setAttribute("aria-disabled", "true");
    }
    $("#csv").href = "/dataset/latest.csv";
    const anchors = Array.from(document.querySelectorAll("a[href]"), (a) =>
      a.getAttribute("href"),
    );
    document.querySelector('link[rel="stylesheet"]').href =
      assets["/style.css"];
    const interactive =
      path === "/history/" ||
      path === "/" ||
      path.startsWith("/rankings/") ||
      path.startsWith("/compare/") ||
      path.startsWith("/tools/");
    for (const script of document.querySelectorAll("script[src]")) {
      const source = script.getAttribute("src");
      if (!interactive || !assets[source]) script.remove();
      else {
        script.src = assets[source];
        if (source === "/app.js") script.dataset.source = assets.data;
      }
    }
    document.getElementById("report-data")?.remove();
    const html = "<!doctype html>\n" + document.documentElement.outerHTML;
    return { title, heading, description, anchors, html, revisionText, zh };
  }

  async function shareCard(page, info) {
    await page.evaluate(({ heading, description, day, zh }) => {
      const canvas = document.querySelector("canvas");
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#f9f8f2";
      ctx.fillRect(0, 0, 1200, 630);
      ctx.fillStyle = "#b34727";
      for (const x of [72, 96, 120]) {
        ctx.beginPath();
        ctx.moveTo(x, 110);
        ctx.lineTo(x + 18, 70);
        ctx.lineTo(x + 31, 70);
        ctx.lineTo(x + 13, 110);
        ctx.fill();
      }
      ctx.fillStyle = "#18332f";
      ctx.font = "bold 42px Georgia, serif";
      ctx.fillText("Harness Trends", 174, 108);
      ctx.font = "26px monospace";
      ctx.textAlign = "right";
      ctx.fillText(day, 1124, 105);
      ctx.textAlign = "left";
      function lines(text, y, height, maxLines) {
        let line = "";
        for (const word of zh ? [...text] : text.split(/(?<= )/)) {
          if (ctx.measureText(line + word).width > 1040) {
            if (--maxLines === 0) {
              ctx.fillText(line.trim() + "…", 72, y, 1050);
              return;
            }
            ctx.fillText(line.trim(), 72, y);
            line = "";
            y += height;
          }
          line += word;
        }
        ctx.fillText(line.trim(), 72, y);
      }
      ctx.font = "bold 66px Georgia, serif";
      lines(heading, 225, 78, 2);
      ctx.fillStyle = "#405951";
      ctx.font = "30px sans-serif";
      lines(description, 390, 42, 3);
      ctx.fillStyle = "#b34727";
      ctx.font = "bold 26px monospace";
      ctx.fillText("harnesstrends.com", 72, 565);
    }, info);
    return page.locator("canvas").screenshot({ type: "png" });
  }

  const cacheDir = ".share-cards";
  fs.mkdirSync(cacheDir, { recursive: true });
  let reused = 0;
  async function cachedCard(card, info, pathname) {
    const file = path.join(cacheDir, digest(pathname));
    const key = digest(
      JSON.stringify([
        process.platform,
        process.arch,
        shareCard.toString(),
        info,
      ]),
    );
    if (fs.existsSync(file)) {
      const cached = fs.readFileSync(file);
      const png = cached.subarray(128);
      if (cached.subarray(0, 128).toString() === key + digest(png)) {
        reused++;
        return png;
      }
    }
    const png = await shareCard(card, info);
    const temp = file + "." + process.pid;
    fs.writeFileSync(
      temp,
      Buffer.concat([Buffer.from(key + digest(png)), png]),
    );
    fs.renameSync(temp, file);
    return png;
  }
  const pages = [];
  const titles = new Set();
  const descriptions = new Set();
  const graph = new Map();
  for (const pair of featuredPairs)
    assert(
      pair.every((slug) => slugs.includes(slug)),
      pair.join(" vs "),
    );
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    const card = await browser.newPage();
    await card.setContent(
      '<style>body{margin:0}</style><canvas width="1200" height="630"></canvas>',
    );
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.route("**/*", (route) => {
      const target = new URL(route.request().url());
      if (target.origin !== originURL) return route.abort();
      const report = reports.get(target.pathname.replace(/^\/zh\//, "/"));
      if (report) {
        const payload = JSON.stringify(report).replaceAll("<", "\\u003c");
        const scripts = `<script id="report-data" type="application/json">${payload}</script><script src="/reports.js"></script>`;
        return route.fulfill({
          contentType: "text/html",
          body: template.replace(
            '<script src="/app.js">',
            (match) => scripts + match,
          ),
        });
      }
      return route.fulfill({
        path: target.pathname.endsWith("/")
          ? "site/index.html"
          : path.join(output, target.pathname),
      });
    });

    for (const chinese of [false, true]) {
      for (const route of paths) {
        const pathname = localized(route, chinese);
        await page.goto(originURL + pathname);
        await page.waitForSelector("main h1", { timeout: 5000 });
        assert.deepEqual(errors, [], pathname + " " + errors.join(", "));
        if (pathname === "/") {
          const files = await page.evaluate(exportFiles, {
            catalog,
            historyScope,
          });
          const expected = Object.keys(data.products).sort();
          for (const records of [
            files["agents.json"],
            files["rankings.json"].rankings,
          ]) {
            assert.deepEqual(records.map((item) => item.name).sort(), expected);
          }
          for (const file of ["latest.csv", "rankings.csv"]) {
            const names = files[file]
              .split("\r\n")
              .slice(1)
              .map((line) => line.split(",")[0]);
            assert.deepEqual([...new Set(names)].sort(), expected, file);
          }
          writeDatasets(files);
          const leaders = files["rankings.json"].rankings.filter(
            (row) => row.rank <= 10,
          );
          for (const [day, items] of Object.entries(history)) {
            if (baselines[day]) continue;
            homeHistory[day] = Object.fromEntries(
              leaders
                .filter(({ name }) => items[name])
                .map(({ name }) => [name, { score: items[name].score }]),
            );
          }
        }
        const imagePath = pathname + "share.png";
        const { html, anchors, revisionText, ...info } = await page.evaluate(
          serializePage,
          pageAssets(route),
        );
        const revision = pageRevision(revisionText, previous[pathname], today);
        revisions[pathname] = revision;
        info.day = revision.lastmod;
        const links = new Set();
        graph.set(pathname, links);
        assert.equal(info.zh, chinese);
        assert(!titles.has(info.title), info.title);
        assert(!descriptions.has(info.description), info.description);
        titles.add(info.title);
        descriptions.add(info.description);
        assert(
          !html.includes("Loading public data") && !html.includes("blob:"),
          pathname,
        );
        for (const link of anchors) {
          const target = new URL(link, originURL + pathname);
          if (target.origin === originURL) links.add(target.pathname);
        }
        write(pathname + "index.html", html);
        write(imagePath, await cachedCard(card, info, pathname));
        pages.push({ pathname, title: info.title });
      }
    }
  } finally {
    await browser.close();
  }
  console.log("Reused", reused, "of", pages.length, "share cards");
  checkLinks(graph, output);
  write(
    "robots.txt",
    `User-agent: *\nAllow: /\n\nSitemap: ${originURL}/sitemap.xml\n`,
  );
  write(
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(({ pathname }) => `  <url><loc>${originURL}${pathname}</loc><lastmod>${revisions[pathname].lastmod}</lastmod></url>`).join("\n")}
</urlset>\n`,
  );
  write(
    "llms.txt",
    `# Harness Trends

> Independent public distribution counters for AI coding agents. HTI combines distribution, community and ecosystem percentiles. Counts include automation and repeat installs. Coverage varies by tool.

${historyScope}

## Data
- [Snapshot](${originURL}/dataset/latest.json)
- [HTI rankings](${originURL}/dataset/rankings.json)
- [History](${originURL}/dataset/history.json)
- [Methodology](${originURL}/dataset/methodology.json)

## Pages
${pages.map(({ title, pathname }) => `- [${title}](${originURL}${pathname})`).join("\n")}
`,
  );
  retainAssets(output, "dist", currentAssets, series);
  fs.writeFileSync(
    "page-revisions.json",
    JSON.stringify(revisions, null, 2) + "\n",
  );
  console.log(
    `Built ${pages.length} bilingual pages and share cards for ${data.date}`,
  );
}
publish("dist", generate).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
