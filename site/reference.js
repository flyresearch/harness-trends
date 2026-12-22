"use strict";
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
    ["quality.json", t("Data quality checks", "数据质量检查")],
    ["versions.json", t("Snapshot and catalog versions", "快照和目录版本")],
    ["history.json", t("Daily HTI history", "HTI 历史记录")],
    ["methodology.json", t("HTI weights and rules", "HTI 权重与规则")],
    [data.date + ".json", t("Dated snapshot", "按日期归档的快照")],
  ];
}

function qualitySummary() {
  if (typeof dataQuality === "undefined") return "";
  const { first, days: count, missing, issues } = dataQuality;
  const reasons = {
    stale: t("retained observation", "沿用旧数据"),
    spike: t("large increase", "大幅上升"),
    drop: t("large decrease", "大幅下降"),
    decrease: t("cumulative counter fell", "累计值回退"),
  };
  const warnings = issues.map((issue) => {
    const values =
      issue.reason === "stale"
        ? issue.asof + " · " + issue.age + t(" days old", " 天前")
        : `${issue.baseline} (${num(issue.before)}) → ${issue.asof} (${num(issue.after)})`;
    return `<li>${issue.name} · ${channelLabels()[issue.channel]} · ${reasons[issue.reason]} · ${values}</li>`;
  });
  return `<h2 id="quality">${t("Data quality", "数据质量")}</h2>
 <p>${first} — ${data.date} UTC · ${count} ${t("daily snapshots", "个每日快照")} · ${issues.length} ${t("counter flags", "项指标提醒")}</p>
 <p>${missing.length ? t("Missing UTC dates", "缺失的 UTC 日期") + " · " + missing.join(", ") : t("All dates since tracking began are present.", "自开始跟踪以来，所有日期均有快照。")}</p>
 ${warnings.length ? `<ul>${warnings.join("")}</ul>` : ""}
 <p>${t("We flag declines in cumulative counters and changes of at least 100 that reach five times the baseline or fall to one fifth. Daily npm counts use the same weekday last week. Other channels use the previous UTC day. Flags preserve reported values. Non-npm observations can be retained for up to seven days before publication pauses.", "累计值回退会触发提醒。相差至少 100 且达到基线 5 倍或降至基线的五分之一也会触发提醒。npm 日下载量对比上周同一天，其他渠道对比前一 UTC 日。提醒保留原始数值。非 npm 数据最多沿用 7 天，超期后暂停发布。")}</p>`;
}

function referenceContent(view, month) {
  const method = `<a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a>`;
  const archive = `<a href="${url(archivePath)}">${t("Snapshot archive", "快照归档")} ↗</a>`;
  if (view === "archive") {
    const dates =
      typeof archiveDates === "undefined" ? [data.date] : archiveDates;
    const intro = month
      ? t(
          `Download daily JSON snapshots for ${month}. Each file contains the last published observations for that UTC date.`,
          `下载 ${month} 的每日 JSON 快照。每份文件包含对应 UTC 日期最后发布的观测数据。`,
        )
      : t(
          "Browse daily AI coding agent data by month. Each snapshot preserves the tools and channels covered on its UTC publication date.",
          "按月浏览 AI 编程工具的每日数据。每份快照保留对应 UTC 发布日的工具和渠道范围。",
        );
    const links = month
      ? dates
          .filter((day) => day.startsWith(month))
          .map(
            (day) =>
              `<a class="source" href="/dataset/${day}.json" download>${day} UTC <b>JSON ↓</b></a>`,
          )
      : archiveMonths(dates).map(
          (key) =>
            `<a class="source" href="${url(archivePath + key + "/")}">${key} ↗</a>`,
        );
    return `<article><p>${intro}</p>${links.join("")}
    <p>${t("Cite Harness Trends with the UTC snapshot date and file URL. For recalculated rankings, include HTI v1. Coverage varies by date. Source providers retain their rights.", "引用时请注明 Harness Trends、UTC 快照日期及文件链接。引用重算排名时请注明 HTI v1。覆盖范围随日期变化，原始来源保留相应权利。")}</p>
    <p>${month ? archive + " · " : ""}${method} · <a href="https://github.com/flyresearch/harness-trends/commits/main/site/data.json">GitHub ↗</a></p></article>`;
  }
  if (view === "about")
    return `<article>
    <p>${t("Harness Trends is an independent project by FlyResearch. We track public package downloads, installations and repository stars for AI coding agents. The dashboard compares how tools are distributed and how their public counters change.", "Harness Trends 是 FlyResearch 的独立项目。我们跟踪 AI 编程工具的公开下载量、安装量和仓库星标，用于比较工具的分发渠道和趋势。")}</p>
    <p>${t("Each tool links to its underlying counters. The list is curated. Automated builds, upgrades and repeat installations affect counts, so they cannot establish unique users or market share.", "各工具详情页均列出原始来源，收录范围由项目维护者选定。自动化构建、升级和重复安装都会影响统计，数据无法衡量独立用户或市场份额。")}</p>
    <p>${method} · <a href="https://github.com/flyresearch/harness-trends/issues">${t("Report a data issue or suggest a tool", "反馈数据问题或推荐工具")} ↗</a></p></article>`;
  if (view === "dataset")
    return `<article>
    <p>${t(`Download public adoption signals for ${rows.length} coding agents. npm covers 365 daily observations through ${data.end}. Other counters include their own observation dates. CSV rows identify the tool, channel, date, value and stale status.`, `下载 ${rows.length} 个 AI 编程工具的公开数据。npm 包含截至 ${data.end} 的 365 天记录。其他渠道分别标注采集日期。CSV 每行列出工具、渠道、日期、数值和旧数据标记。`)}</p>
    <p>${historyScope()}</p>
    <p>${t("Rankings include HTI scores, observed dimensions and rank changes. Missing observations are left blank. Dated files use the last published snapshot of each UTC day.", "排名包含 HTI、维度得分与名次变化。缺失数据留空。日期文件取每个 UTC 日最后发布的快照。")}</p>
    ${downloads()
      .map(
        ([file, label]) =>
          `<a class="source" href="/dataset/${file}" download>${label}<b>${file} ↓</b></a>`,
      )
      .join("")}
    ${qualitySummary()}
    <p>${method} · ${archive}</p></article>`;
  return `<article>${answer(t("What is the Harness Trends Index?", "什么是 Harness Trends 综合指数？"), t("HTI measures relative visibility among tracked coding agents. Distribution contributes 60%, GitHub stars 20% and VS Code installs 20%. Missing dimensions receive 50 points.", "HTI 衡量样本内编程工具的相对表现。分发占 60%，GitHub 星标和 VS Code 安装量各占 20%。缺失维度取 50 分。"), url("/methodology/"))}${rankingAnswer()}${indexMethod()}
    <h2>${t("How to cite HTI", "如何引用 HTI")}</h2>
    <p>Harness Trends (${data.date}). Harness Trends Index, v1. <a href="/dataset/${data.date}.json">${t("Source snapshot", "原始快照")} ↗</a></p>
    <p>${method} · <a href="${url("/dataset/")}">${t("Download scores and history", "下载得分和历史数据")} ↗</a></p></article>
    ${indexTable(indexRows.map((entry) => entry.tool))}`;
}

function historyScope() {
  return t(
    "HTI charts and history.json include available snapshots for the latest snapshot date and the preceding 90 calendar days. The history page covers every archived UTC date. Rankings use the current HTI formula, the last snapshot of each UTC day and that day’s catalog. versions.json records original versions and npm cutoffs. Reports use the closing catalog and require npm coverage of both periods.",
    "HTI 曲线和 history.json 收录最新快照日及此前 90 个自然日内的可用快照。历史页可查询全部归档日期。排名按当前 HTI 公式、每个 UTC 日最后一份快照和当日目录重算。versions.json 记录原始版本和 npm 截止日。报告按期末目录统计，要求 npm 数据覆盖本期与上期。",
  );
}

function indexMethod() {
  return `<h2>Harness Trends Index · v1</h2>
    <p>${t("HTI measures relative visibility across the tracked tools. For each channel, sort counts from highest to lowest. Tied counts share a displayed rank (1, 1, 3). With N tools and average tied rank R, the percentile is 100 × (N − R) / (N − 1). A single observation scores 50.", "HTI 衡量工具在跟踪样本中的相对表现。每个渠道按数值降序排列，样本数为 N，并列时展示相同名次（1、1、3），计算得分取平均名次 R。百分位得分为 100 × (N − R) / (N − 1)。仅有一个样本时计 50 分。")}</p>
    <p>${t("Distribution uses the highest percentile across npm (30 days), Homebrew (30 days) and PyPI (last month). Community uses GitHub stars. Ecosystem uses VS Code installs. HTI = 0.60 × distribution + 0.20 × community + 0.20 × ecosystem. Changing the npm view leaves this window fixed.", "分发取 npm 近 30 天、Homebrew 近 30 天、PyPI 月下载量三项百分位中的最高值。社区采用 GitHub 星标，生态采用 VS Code 安装量。HTI = 0.60 × 分发 + 0.20 × 社区 + 0.20 × 生态。切换 npm 周期时，指数仍用固定窗口。")}</p>
    <p>${t("Coverage counts observed dimensions out of three. Missing dimensions show a dash and contribute 50 before weighting. Small samples and more distribution channels can favor a tool. A warning marks retained counters. Equal scores at six decimals share a rank. Displayed scores round to one decimal.", "覆盖度统计三个维度中有数据的个数。缺失维度显示横线，按 50 分加权。样本较小或分发渠道较多可能使工具得分偏高。警告标记沿用的旧数据。得分保留六位小数后相同则并列，页面展示一位小数。")}</p>
    <p>${t("Coverage is limited at one observed dimension, partial at two and full at three. Filters keep global ranks. Tool pages and ranking exports show how scores and ranks change when all missing dimensions receive 0 or 100 instead of 50. These scenarios measure sensitivity to the assumption.", "覆盖 1 个维度为有限，2 个为部分，3 个为完整。筛选后保留全局名次。工具页和排名导出展示所有缺失维度统一取 0 或 100 时的得分与名次，用来衡量结果对赋值假设的敏感程度。")}</p>
    <p>${historyScope()}</p>
    <p>${t("Rank change is earlier rank minus current rank. Momentum ranks the seven-day HTI point change. We skip changes if either snapshot is missing, uses stale counters or uses different channels or source identifiers. Catalog changes can move ranks.", "名次变化为此前名次减去当前名次，增长势头按 7 天 HTI 分差排名。缺少快照、任一端含旧数据或工具的跟踪渠道或来源标识发生变化时，跳过该时段的计算。样本调整也会影响排名。")}</p>`;
}

function methodology() {
  return `<article>${indexMethod()}<h2>${t("What counts as a download?", "下载量代表什么？")}</h2><p>${t("The market brief covers 30 days. The chart shows rolling seven-day shares over 90 days, grouping packages outside the top four by 30-day downloads. Rankings use their own selected period. Share Δ measures the change in percentage points. Each mini chart uses its own scale. We sum daily downloads of each listed npm package. Automated builds, updates and repeat installs all contribute. Direct binaries and platform-specific packages are excluded. Sample share divides one package’s total by downloads of all tracked npm packages, even when comparing a subset. It cannot measure active users or market share.", "简报覆盖近 30 天。面积图展示近 90 天的 7 天滚动份额，近 30 天排名前四之外的包合并为其他。排行榜可独立切换周期，份额变化以百分点计，迷你趋势图各自使用独立刻度。汇总所列 npm 主包每日下载量，包括自动构建、更新和重复下载，不含直接下载的二进制文件及平台子包。样本占比分母始终为全部样本主包同期下载总量。无法据此推算活跃用户或真实市场份额。")}</p><p>${t("Change compares the preceding equal period. A dash means no baseline or zero denominator. Daily series use the latest complete npm window. Early zeros may predate a package launch. Registry reporting anomalies can distort trends.", "环比采用前一等长周期。缺少基期或分母为零时显示横线。使用 npm 最近完整窗口，早期零值可能早于包发布。注册表统计异常可能影响趋势。")}</p><h2>${t("Five separate channels", "五个独立渠道")}</h2><p>${t("GitHub stars and Marketplace installs are cumulative counters. Some extensions serve a broader product family. Homebrew counts rolling 30-day installs. Antigravity CLI (agy) uses the antigravity-cli cask. It excludes the IDE, desktop app and direct installers. Compare shows each tool’s tracked channels. Only tools with npm data appear in npm charts and rankings. PyPI uses the PyPI Stats last-month figure. Kimi Code and the legacy Python CLI are tracked separately. We never add these channels together.", "GitHub 星标和扩展市场安装数为累计值，部分扩展覆盖整个产品系列。Homebrew 取近 30 天安装量。Antigravity CLI（agy）仅统计 antigravity-cli，不含 IDE、桌面应用或官网脚本安装。对比页展示各工具已跟踪的渠道。npm 图表和排名仅包含有 npm 数据的工具。PyPI 取 PyPI Stats 上月窗口。Kimi Code 与旧 Python CLI 分列，各渠道独立统计。")}</p><p>${t("Updated daily at 10:21 UTC. An incomplete npm batch blocks publication. Other missing counters can reuse the last observation for up to seven days before a refresh fails. Choose a tool to inspect sources.", "每日 UTC 10:21 计划采集。npm 样本不完整则保留上一版。其他渠道失败时标记旧数据及日期，最多沿用 7 天，超期则保留上一版。点击工具名可查原始来源。")}</p><a href="https://github.com/flyresearch/harness-trends/commits/main/site/data.json">${t("Snapshot history", "历史快照")} ↗</a><h2>${t("Product identification", "产品标识")}</h2><p>${t("Harness Trends is independent. Icons identify the tools or their publishers. All marks belong to their respective owners. No endorsement is implied.", "Harness Trends 独立运营。图标用于识别工具或其发布方，商标归各自权利人所有，不代表官方背书。")} <a href="https://github.com/flyresearch/harness-trends/blob/main/ICONS.md">${t("Sources and notices", "图标来源与声明")} ↗</a></p></article>`;
}
