"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const {
  originURL,
  publicPaths,
  featuredPairs,
  localized,
} = require("./site/routes");
const { toolSlug } = require("./site/brief");
const data = require("./site/data.json");
const slugs = Object.keys(data.products).map(toolSlug);
const paths = publicPaths(slugs);
const output = "dist";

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
  // Keep one version per UTC date, including dates older than the chart window.
  const dates = new Set([data.date]);
  write("dataset/" + data.date + ".json", fs.readFileSync("site/data.json"));
  const commits = execFileSync(
    "git",
    ["log", "--first-parent", "--format=%H", "--", "site/data.json"],
    { encoding: "utf8" },
  );
  for (const commit of commits.trim().split("\n")) {
    const raw = execFileSync("git", ["show", commit + ":site/data.json"]);
    const { date } = JSON.parse(raw);
    if (dates.has(date)) continue;
    dates.add(date);
    write("dataset/" + date + ".json", raw);
  }
}

function exportFiles() {
  const ranked = indexRows.map(
    ({
      tool,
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
      rank_change_7d: week,
      rank_change_30d: month,
      issue_7d: weekIssue,
      issue_30d: monthIssue,
      stale,
    }),
  );
  const agents = rows.map(({ name, slug, ...sources }) => ({
    name,
    slug,
    command: commands[slug] || null,
    channels: Object.fromEntries(
      Object.entries(sources).map(([key, { id, url }]) => [key, { id, url }]),
    ),
  }));
  const today = Object.fromEntries(
    indexRows.map(({ tool, rank, score, coverage, channelSet, stale }) => [
      tool.name,
      { rank, score, coverage, channelSet, stale },
    ]),
  );
  return {
    "latest.json": data,
    "latest.csv": csv.join("\r\n"),
    "agents.json": agents,
    "rankings.json": { date: data.date, version: 1, rankings: ranked },
    "rankings.csv": [
      Object.keys(ranked[0]),
      ...ranked.map((row) => Object.values(row)),
    ].join("\r\n"),
    "history.json": { ...snapshots, [data.date]: today },
    "methodology.json": {
      version: 1,
      weights: { distribution: 0.6, community: 0.2, ecosystem: 0.2 },
      percentile: "100 * (N - midrank) / (N - 1)",
      singleton: 50,
      missing: 50,
      distribution: "max(npm 30d, Homebrew 30d, PyPI last month) by percentile",
      community: "GitHub stars",
      ecosystem: "VS Code installs",
      changes: "Exact UTC dates, fresh observations and matching channels",
      url: originURL + "/methodology/",
    },
  };
}

// Runs inside the same browser context as the interactive dashboard.
function serializePage({ path, imagePath }) {
  const absolute = (route) => originURL + url(route);
  const canonical = absolute(path);
  const home = path === "/";
  const title = document.title;
  const heading = home
    ? t("AI coding agent adoption trends", "AI 编程工具趋势")
    : $("h1").textContent;
  const first = $(".findings") || $("article p") || $(".dek");
  const summary = first.textContent.replace(/\s+/g, " ").trim();
  const detail = {
    "/": t(
      `Track ${rows.length} AI coding agents across npm, GitHub, VS Code, Homebrew and PyPI. Compare HTI rankings, download trends and daily public data.`,
      `跟踪 ${rows.length} 个 AI 编程工具在 npm、GitHub、VS Code、Homebrew 和 PyPI 上的表现，查看 HTI 排名和每日趋势。`,
    ),
    "/compare/": t(
      "Compare up to six coding agents by HTI, npm downloads, Homebrew installs, PyPI, GitHub stars and extension installs.",
      "一次对比最多六个 AI 编程工具的 HTI 得分、下载量、安装量和 GitHub 星标。",
    ),
    [htiPath]: t(
      "Explore the Harness Trends Index formula, current scores, historical data and citation guide.",
      "查看 Harness Trends Index 的计算方法、当前得分、历史数据和引用方式。",
    ),
  };
  if (path.startsWith("/tools/")) {
    const entry = indexRows.find((r) => r.tool.slug === path.split("/")[2]);
    const names = Object.keys(entry.channels)
      .map(
        (key) =>
          ({
            npm: "npm",
            brew: "Homebrew",
            gh: "GitHub",
            vs: "VS Code",
            py: "PyPI",
          })[key],
      )
      .join(", ");
    detail[path] = t(
      `${heading} ranks #${entry.rank} of ${rows.length} with ${indexScore(entry.score)} HTI points on ${data.date}. Explore ${names} statistics and sources.`,
      `${data.date}，${heading} 在 ${rows.length} 个工具中排名第 ${entry.rank}，HTI 得分 ${indexScore(entry.score)}。查看 ${names} 数据与来源。`,
    );
  }
  const description =
    detail[path] ||
    (summary.length > 165
      ? summary.slice(0, 162).replace(/\s+\S*$/, "") + "…"
      : summary);
  $('meta[name="description"]').content = description;
  function tag(type, attrs) {
    const el = document.createElement(type);
    for (const [key, value] of Object.entries(attrs))
      el.setAttribute(key, value);
    document.head.append(el);
  }
  tag("link", { rel: "canonical", href: canonical });
  for (const lang of ["en", "zh-Hans", "x-default"])
    tag("link", {
      rel: "alternate",
      hreflang: lang,
      href: originURL + localized(path, lang === "zh-Hans"),
    });
  for (const [key, value] of Object.entries({
    "og:type": "website",
    "og:site_name": "Harness Trends",
    "og:title": title,
    "og:description": description,
    "og:url": canonical,
    "og:locale": zh ? "zh_CN" : "en_US",
    "og:image": originURL + imagePath,
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": heading,
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": originURL + imagePath,
  }))
    tag("meta", {
      [key.startsWith("og:") ? "property" : "name"]: key,
      content: value,
    });
  const entity = {
    "@type": home ? "WebSite" : "WebPage",
    url: canonical,
    name: title,
    description,
    inLanguage: document.documentElement.lang,
  };
  if (path.startsWith("/tools/")) {
    const tool = findTool(path.split("/")[2]);
    entity.mainEntity = {
      "@type": "SoftwareApplication",
      name: tool.name,
      alternateName: commands[tool.slug],
      applicationCategory: "DeveloperApplication",
    };
  }
  if (path === "/dataset/") {
    entity["@type"] = "Dataset";
    entity.dateModified = data.date;
    entity.creator = {
      "@type": "Organization",
      name: "Harness Trends",
      url: originURL,
    };
    entity.distribution = downloads().map(([file, name]) => ({
      "@type": "DataDownload",
      name,
      contentUrl: originURL + "/dataset/" + file,
      encodingFormat: file.endsWith(".csv") ? "text/csv" : "application/json",
    }));
  }
  const tools = path.startsWith("/rankings/")
    ? Array.from(document.querySelectorAll("#rankings tbody .tool"))
    : path.startsWith("/compare/") || path === htiPath
      ? Array.from(
          document.querySelector(".comparison").querySelectorAll("tbody .tool"),
        )
      : [];
  if (tools.length)
    entity.mainEntity = {
      "@type": "ItemList",
      numberOfItems: tools.length,
      itemListElement: tools.map((a, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: a.textContent,
        url: a.href,
      })),
    };
  const graph = [entity];
  if (path.startsWith("/tools/"))
    assertPage($(".source") && $(".findings"), "tool data");
  if (path.includes("-vs-")) assertPage(tools.length === 2, "comparison");
  if (path === "/rankings/")
    assertPage(tools.length === rows.length, "overall ranking");
  function assertPage(condition, content) {
    if (!condition) throw new Error("Missing " + content + " at " + path);
  }
  if (!home)
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Harness Trends",
          item: absolute("/"),
        },
        { "@type": "ListItem", position: 2, name: heading, item: canonical },
      ],
    });
  const schema = document.createElement("script");
  schema.type = "application/ld+json";
  schema.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": graph,
  }).replaceAll("<", "\\u003c");
  document.head.append(schema);
  $("#csv").href = "/dataset/latest.csv";
  const anchors = Array.from(document.querySelectorAll("a[href]"), (a) =>
    a.getAttribute("href"),
  );
  const html = "<!doctype html>\n" + document.documentElement.outerHTML;
  return { title, heading, description, anchors, html, day: data.date, zh };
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

async function build() {
  const pages = [];
  const titles = new Set();
  const descriptions = new Set();
  const links = new Set();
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
      return route.fulfill({
        path: path.join(
          "site",
          target.pathname.endsWith("/") ? "index.html" : target.pathname,
        ),
      });
    });
    fs.cpSync("site", output, { recursive: true });
    for (const chinese of [false, true]) {
      for (const route of paths) {
        const pathname = localized(route, chinese);
        await page.goto(originURL + pathname);
        await page.waitForSelector("main h1", { timeout: 5000 });
        assert.deepEqual(errors, [], pathname + " " + errors.join(", "));
        if (pathname === "/") writeDatasets(await page.evaluate(exportFiles));
        const imagePath = pathname + "share.png";
        const { html, anchors, ...info } = await page.evaluate(serializePage, {
          path: route,
          imagePath,
        });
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
        write(imagePath, await shareCard(card, info));
        pages.push({ pathname, title: info.title });
      }
    }
  } finally {
    await browser.close();
  }
  const known = new Set(pages.map((p) => p.pathname));
  for (const link of links) {
    assert(
      link.endsWith("/")
        ? known.has(link)
        : fs.existsSync(path.join(output, link)),
      "Broken link: " + link,
    );
  }
  for (const route of known) assert(links.has(route), "Orphan page: " + route);
  write(
    "robots.txt",
    `User-agent: *\nAllow: /\n\nSitemap: ${originURL}/sitemap.xml\n`,
  );
  write(
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(({ pathname }) => `  <url><loc>${originURL}${pathname}</loc><lastmod>${data.date}</lastmod></url>`).join("\n")}
</urlset>\n`,
  );
  write(
    "llms.txt",
    `# Harness Trends

> Independent public distribution counters for AI coding agents. HTI combines distribution, community and ecosystem percentiles. Counts include automation and repeat installs. Coverage varies by tool.

## Data
- [Snapshot](${originURL}/dataset/latest.json)
- [HTI rankings](${originURL}/dataset/rankings.json)
- [History](${originURL}/dataset/history.json)
- [Methodology](${originURL}/dataset/methodology.json)

## Pages
${pages.map(({ title, pathname }) => `- [${title}](${originURL}${pathname})`).join("\n")}
`,
  );
  console.log(
    `Built ${pages.length} bilingual pages and share cards for ${data.date}`,
  );
}
build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
