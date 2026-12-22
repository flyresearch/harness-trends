"use strict";
function updateMetadata(path, custom, periodChanged) {
  const imagePath = url(path) + "share.png";
  document.head
    .querySelectorAll(
      'link[rel="canonical"], link[hreflang], meta[property^="og:"], meta[name^="twitter:"], meta[name="robots"], script[type="application/ld+json"]',
    )
    .forEach((el) => el.remove());
  const absolute = (route) => originURL + url(route);
  const canonical = absolute(path);
  const home = path === "/";
  const title = document.title;
  const heading = home
    ? t("AI coding agent adoption trends", "AI 编程工具趋势")
    : $("h1").textContent;
  const first = path.startsWith("/reports/")
    ? $("article p")
    : $(".findings") || $("article p") || $(".dek");
  const excerpt = first.cloneNode(true);
  excerpt.querySelectorAll("a").forEach((link) => link.remove());
  const summary = excerpt.textContent.replace(/\s+/g, " ").trim();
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
  if (path.includes("-vs-")) {
    detail[path] = t(
      `Compare ${heading} by HTI rank, score and shared distribution channels on ${data.date}.`,
      `${data.date}，${heading} 的 HTI 综合排名、得分和共同渠道数据对比。`,
    );
  }
  if (custom) {
    const names = selected.map(displayName).join(t(", ", "、"));
    detail[path] = t(
      `Compare HTI scores and public channel counts for ${names} on ${data.date}.`,
      `对比 ${names} 在 ${data.date} 的 HTI 得分与渠道数据。`,
    );
  }
  if (custom && !selected.length) detail[path] = selectionWarning;
  if (periodChanged && !path.startsWith("/rankings/"))
    detail[path] =
      t(
        "npm downloads over " + days + " days through " + data.end + ". ",
        "截至 " + data.end + " 的近 " + days + " 天 npm 下载量。",
      ) + (detail[path] || summary);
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
  const filtered =
    $("#rankings") &&
    ($("#rankings input").value || Number($("#coverage")?.value) > 0);
  if (custom || filtered || (path === "/history/" && location.search))
    tag("meta", { name: "robots", content: "noindex,follow" });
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
    "twitter:card": custom || periodChanged ? "summary" : "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": originURL + imagePath,
  })) {
    if ((custom || periodChanged) && key.includes("image")) continue;
    tag("meta", {
      [key.startsWith("og:") ? "property" : "name"]: key,
      content: value,
    });
  }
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
      ...projectIdentity(tool),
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
  const tools =
    path === "/history/"
      ? Array.from(main.querySelectorAll("tbody th .tool,tbody th .retired"))
      : path.startsWith("/rankings/")
        ? Array.from(document.querySelectorAll("#rankings tbody .tool"))
        : (path.startsWith("/compare/") && selected.length) || path === htiPath
          ? Array.from(
              document
                .querySelector(".comparison")
                .querySelectorAll("tbody .tool"),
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
  if (path === "/history/") {
    entity.abstract = timeline.npmNote;
    entity.temporalCoverage = timeline.from
      ? timeline.from + "/" + timeline.to
      : timeline.to;
    entity.citation = [timeline.from, timeline.to]
      .filter(Boolean)
      .map((day) => originURL + "/dataset/" + day + ".json");
  }
  if (path.startsWith("/reports/")) {
    entity["@type"] = path === "/reports/" ? "CollectionPage" : "Report";
    if (path !== "/reports/") {
      entity.abstract = npmWindowNote(reportData);
      entity.headline = heading;
      entity.temporalCoverage = reportData.start + "/" + reportData.end;
      entity.author = {
        "@type": "Organization",
        name: "Harness Trends",
        url: originURL,
      };
      entity.citation = reportSources().map(
        (day) => originURL + "/dataset/" + day + ".json",
      );
    }
  }
  const questions = Array.from(main.querySelectorAll(".answer"), (block) => {
    const text = block.querySelector("p").cloneNode(true);
    const source = text.querySelector("a");
    source.remove();
    return {
      "@type": "Question",
      name: block.querySelector("h3").textContent,
      acceptedAnswer: {
        "@type": "Answer",
        text: text.textContent.trim(),
        citation: source.href,
      },
    };
  });
  if (questions.length) entity.hasPart = questions;
  const graph = [entity];
  if (path.startsWith("/tools/"))
    assertPage($(".source") && $(".findings"), "tool data");
  if (path.includes("-vs-"))
    assertPage(tools.length === path.split("-vs-").length, "comparison");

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
}
