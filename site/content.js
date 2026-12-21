"use strict";

function channelLabels() {
  return {
    npm: t("npm downloads", "npm 下载量"),
    gh: t("GitHub stars", "GitHub 星标"),
    vs: t("VS Code installs", "VS Code 安装量"),
    brew: t("Homebrew installs · 30d", "Homebrew 安装量 · 30天"),
    py: t("PyPI · month", "PyPI · 月下载量"),
  };
}

function toolSummary(entry) {
  const name = displayName(entry.tool);
  const labels = channelLabels();
  const facts = Object.entries(entry.channels).map(([key, channel]) => {
    const source = entry.tool[key];
    const value = key === "npm" ? windowTotal(source.value, 30) : source.value;
    const day = key === "npm" ? data.end : source.asof;
    const count = rows.filter((r) => r[key]).length;
    const label =
      key === "npm"
        ? t("npm downloads · 30d", "npm 下载量 · 30天")
        : labels[key];
    return `${label} · ${num(value)} (#${channel.rank}/${count}, ${day}${source.error ? t(", stale", "，旧数据") : ""})`;
  });
  const npm = entry.tool.npm;
  let trend = "";
  if (npm) {
    const baseline = windowTotal(npm.value, 30, 30);
    if (baseline) {
      const change = (
        100 *
        (windowTotal(npm.value, 30) / baseline - 1)
      ).toFixed(1);
      trend = t(
        ` The 30-day npm download change was ${change}% compared with the previous 30 days.`,
        `npm 下载量较前 30 天变化 ${change}%。`,
      );
    }
  }
  return (
    t(
      `On ${data.date}, ${name} ranked #${entry.rank} of ${rows.length} coding agents in the Harness Trends Index with ${indexScore(entry.score)}/100 across ${entry.coverage} of 3 observed dimensions. ${facts.join(". ")}.`,
      `${data.date}，${name} 在 ${rows.length} 个 AI 编程工具中综合排名第 ${entry.rank}，HTI 得分 ${indexScore(entry.score)}/100，覆盖 ${entry.coverage}/3 个维度。${facts.join("。")}。`,
    ) + trend
  );
}

function comparisonSummary(labels) {
  const entries = selected.map((tool) =>
    indexRows.find((r) => r.tool === tool),
  );
  const scores = entries
    .map(
      (r) =>
        `${displayName(r.tool)} ${indexScore(r.score)} (#${r.rank}, ${r.coverage}/3)`,
    )
    .join(" · ");
  const common = Object.keys(labels).filter((key) =>
    selected.every((tool) => tool[key]),
  );
  const report = common.map((key) => {
    const counts = selected.map((tool) =>
      key === "npm" ? total(tool) : tool[key].value,
    );
    const top = Math.max(...counts);
    const names = selected
      .filter((_, i) => counts[i] === top)
      .map(displayName)
      .join(", ");
    const label =
      key === "npm"
        ? t(`npm downloads over ${days} days`, `npm 近 ${days} 天下载量`)
        : labels[key];
    const stale = selected.some((tool) => tool[key].error);
    return `${label} — ${names} (${num(top)}${stale ? t(", stale data", "，含旧数据") : ""})`;
  });
  const lead = report.length
    ? t("Highest counts across shared channels", "共同渠道中数值最高的工具") +
      " · " +
      report.join(" · ")
    : t(
        "These tools have no tracked channel in common.",
        "所选工具没有共同跟踪的渠道。",
      );
  return `<p class="findings">${data.date} · HTI ${t("score, global rank and coverage", "得分、综合排名和覆盖度")} · ${scores}</p>
    ${selected.length > 1 ? `<p class="findings">${lead}</p>` : ""}`;
}

function pairLinks(tool) {
  const pairs = tool
    ? featuredPairs.filter((pair) => pair.includes(tool.slug))
    : featuredPairs;
  if (!pairs.length) return "";
  return `<section><h2>${t("Featured comparisons", "精选对比")}</h2><div class="pair-links">${pairs
    .map(
      (pair) =>
        `<a href="${url(pairPath(pair))}">${pair.map((slug) => displayName(findTool(slug))).join(" vs ")}</a>`,
    )
    .join("")}</div></section>`;
}

function rankingSummary(labels) {
  if (metric === "momentum")
    return t(
      "Changes in HTI points over seven days, using tools with comparable snapshots.",
      "按可比快照计算 7 天内 HTI 分数变化。",
    );
  if (metric === "overall")
    return t(
      `The Harness Trends Index ranks ${rows.length} AI coding agents by distribution, community and ecosystem. ${displayName(indexRows[0].tool)} ranks first at ${indexScore(indexRows[0].score)} points.`,
      `Harness Trends Index 从分发、社区和生态三个维度对 ${rows.length} 个 AI 编程工具评分。${displayName(indexRows[0].tool)} 以 ${indexScore(indexRows[0].score)} 分位列第一。`,
    );
  const ranked =
    metric === "npm" ? rankings(rows, days) : channelRankings(rows, metric);
  const label =
    metric === "npm"
      ? t(
          `${days}-day npm downloads through ${data.end}`,
          `截至 ${data.end} 近 ${days} 天 npm 下载量`,
        )
      : labels[metric];
  const leaders = ranked
    .filter((r) => r.rank === 1)
    .map((r) => displayName(r.tool))
    .join(", ");
  return t(
    `${label} across ${ranked.length} tools. Highest count · ${leaders} (${num(ranked[0].count)}).`,
    `${label}，覆盖 ${ranked.length} 个工具。${leaders} 以 ${num(ranked[0].count)} 位列第一。`,
  );
}

function downloads() {
  return [
    ["latest.json", t("Complete snapshot", "完整快照")],
    ["latest.csv", t("Channel observations", "渠道观测数据")],
    [
      "agents.json",
      t("Tool names, aliases and sources", "工具名称、别名和来源"),
    ],
    ["rankings.json", t("HTI scores and dimensions", "HTI 得分与分项")],
    ["rankings.csv", t("HTI rankings", "HTI 排行榜")],
    ["history.json", t("Daily HTI history", "HTI 历史记录")],
    ["methodology.json", t("HTI weights and rules", "HTI 权重与规则")],
    [data.date + ".json", t("Dated snapshot", "按日期归档的快照")],
  ];
}

function referenceContent(view) {
  const method = `<a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a>`;
  if (view === "about")
    return `<article>
    <p>${t("Harness Trends is an independent project by FlyResearch. We track public package downloads, installations and repository stars for AI coding agents. The dashboard compares how tools are distributed and how their public counters change.", "Harness Trends 是 FlyResearch 的独立项目。我们跟踪 AI 编程工具的公开下载量、安装量和仓库星标，用于比较工具的分发渠道和趋势。")}</p>
    <p>${t("Each tool links to its underlying counters. The list is curated. Automated builds, upgrades and repeat installations affect counts, so they cannot establish unique users or market share.", "各工具详情页均列出原始来源，收录范围由项目维护者选定。自动化构建、升级和重复安装都会影响统计，数据无法衡量独立用户或市场份额。")}</p>
    <p>${method} · <a href="https://github.com/flyresearch/harness-trends/issues">${t("Report a data issue or suggest a tool", "反馈数据问题或推荐工具")} ↗</a></p></article>`;
  if (view === "dataset")
    return `<article>
    <p>${t(`Download public adoption signals for ${rows.length} coding agents. npm covers 365 daily observations through ${data.end}. Other counters include their own observation dates. CSV rows identify the tool, channel, date, value and stale status.`, `下载 ${rows.length} 个 AI 编程工具的公开数据。npm 包含截至 ${data.end} 的 365 天记录。其他渠道分别标注采集日期。CSV 每行列出工具、渠道、日期、数值和旧数据标记。`)}</p>
    <p>${t("Rankings include HTI scores, observed dimensions and rank changes. Missing observations are left blank. Dated files use the last published snapshot of each UTC day.", "排名包含 HTI、维度得分与名次变化。缺失数据留空。日期文件取每个 UTC 日最后发布的快照。")}</p>
    ${downloads()
      .map(
        ([file, label]) =>
          `<a class="source" href="/dataset/${file}" download>${label}<b>${file} ↓</b></a>`,
      )
      .join("")}
    <p>${method} · <a href="https://github.com/flyresearch/harness-trends/commits/main/site/data.json">${t("Snapshot archive", "快照归档")} ↗</a></p></article>`;
  return `<article><p>${rankingSummary(channelLabels())}</p>${indexMethod()}
    <h2>${t("How to cite HTI", "如何引用 HTI")}</h2>
    <p>Harness Trends (${data.date}). Harness Trends Index, v1. <a href="/dataset/${data.date}.json">${t("Source snapshot", "原始快照")} ↗</a></p>
    <p>${method} · <a href="${url("/dataset/")}">${t("Download scores and history", "下载得分和历史数据")} ↗</a></p></article>
    ${indexTable(indexRows.map((entry) => entry.tool))}`;
}
