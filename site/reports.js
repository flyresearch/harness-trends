"use strict";
const reportData = JSON.parse(
  document.getElementById("report-data").textContent,
);

function reportLabel(kind) {
  return kind === "weekly"
    ? t("Weekly report", "周报")
    : t("Monthly report", "月报");
}
function reportHeading() {
  return reportData.editions
    ? t("Weekly and monthly reports", "周报与月报")
    : t("AI coding agents", "AI 编程工具") +
        " · " +
        reportLabel(reportData.kind) +
        " · " +
        reportData.id;
}
function reportSources() {
  return [reportData.baseline, reportData.end, reportData.source];
}
function snapshotLink(day) {
  return `<a href="/dataset/${day}.json">${day} JSON ↗</a>`;
}
function reportTool(name) {
  const tool = rows.find((row) => row.name === name);
  return tool ? toolLink(tool) : name;
}
function reportTable(headers, body) {
  return `<div class="table"><table><thead><tr>${headers.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead>
 <tbody>${body.map(([name, ...cells]) => `<tr><th scope="row">${reportTool(name)}</th>${cells.map((value) => `<td>${value}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function difference(value) {
  return value == null ? "—" : (value > 0 ? "+" : "") + num(value);
}
function npmReport(range, preview) {
  const { npm, start, end, previousStart, baseline } = range;
  const table = reportTable(
    [
      t("Tool", "工具"),
      t("Downloads", "下载量"),
      t("Previous", "上期"),
      t("Change", "变化量"),
    ],
    (preview ? npm.slice(0, 5) : npm).map(({ name, current, previous }) => [
      name,
      num(current),
      previous == null ? "—" : num(previous),
      previous == null ? "—" : difference(current - previous),
    ]),
  );
  let summary = "";
  if (npm.length) {
    const leaders = npm
      .filter((row) => row.current === npm[0].current)
      .map((row) => row.name)
      .join(", ");
    const count = num(npm[0].current);
    const closing = !preview || range.frozen;
    summary = answer(
      t(
        `Which coding agent led npm downloads in ${range.id}?`,
        `${range.id} 哪个编程工具的 npm 下载量最高？`,
      ),
      t(
        `From ${start} through ${end}, ${leaders} led ${npm.length} ${closing ? "packages matched to the closing catalog" : "packages in the current catalog"} with ${count} npm downloads.`,
        `${start} 至 ${end}，${leaders} 以 ${count} 次 npm 下载量位列 ${npm.length} 个${closing ? "匹配期末目录的包" : "当前目录中的包"}之首。`,
      ),
      "/dataset/" + range.source + ".json",
    );
  }
  return `<section><h2>${preview ? range.id + " · " : ""}${t("npm downloads", "npm 下载量")}</h2>
 ${summary}<p class="caption">${t("Previous period", "上期")} · ${previousStart} — ${baseline} UTC · ${t("npm series through", "npm 序列截至")} ${range.sourceEnd}</p>
 ${npm.length ? table : `<p>${t("No comparable packages.", "暂无可比的包。")}</p>`}</section>`;
}
function reportContent() {
  const method = `<a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a>`;
  if (reportData.editions) {
    const lists = ["weekly", "monthly"].map((kind) => {
      const links = reportData.editions
        .filter((item) => item.kind === kind)
        .map(
          (item) =>
            `<a class="source" href="${url(item.path)}">${item.id} ↗ <small>${item.start} — ${item.end}</small></a>`,
        )
        .join("");
      return links
        ? `<section><h2>${reportLabel(kind)}</h2>${links}</section>`
        : "";
    });
    return `<article><p>${t("Track AI coding agent rankings, npm downloads, Homebrew installs and GitHub stars by ISO week and calendar month.", "按 ISO 周和自然月查看 AI 编程工具的综合排名、npm 下载量、Homebrew 安装量和 GitHub 星标变化。")}</p>
   <div class="edition-list">${lists.join("")}</div>
   <p>${t("Top five previews use the current catalog until publication, then follow the report. Downloads include updates and automation.", "前五名预览在完整报告发布前使用当前目录，发布后沿用报告数据。下载量包含更新与自动化请求。")}</p></article>
   ${reportData.previews.map((range) => npmReport(range, true)).join("")}
   <article><h2>${t("When are reports published?", "何时发布完整报告？")}</h2>
   <p>${t("Reports appear after we have comparable HTI snapshots for consecutive Sundays or month ends and matching npm series covering both periods. Dates use UTC.", "当连续两个周日或月末有可比的 HTI 快照，且 匹配的 npm 数据完整覆盖上期和本期时，自动发布报告。日期均采用 UTC。")}</p>
   <p class="caption"><a href="${url(archivePath)}">${t("Snapshot archive", "快照归档")} ↗</a> · ${method}</p></article>`;
  }
  const {
    id,
    start,
    end,
    baseline,
    total,
    top,
    movements,
    counters,
    added,
    removed,
    changed,
  } = reportData;
  const leaders = top
    .filter((r) => r.rank === 1)
    .map((r) => r.name)
    .join(", ");
  const rankings = reportTable(
    [t("Tool", "工具"), t("Rank", "排名"), "HTI", t("Rank change", "名次变化")],
    top.map((row) => [
      row.name,
      "#" + row.rank,
      indexScore(row.score) + (row.stale ? " ⚠" : ""),
      difference(movements.find((item) => item.name === row.name)?.change),
    ]),
  );
  function movers(sign) {
    const best = Math.max(0, ...movements.map((row) => row.change * sign));
    if (!best) return t("None", "无");
    return (
      movements
        .filter((row) => row.change * sign === best)
        .map((row) => row.name)
        .join(", ") +
      " (" +
      difference(best * sign) +
      ")"
    );
  }
  const changes = reportTable(
    [
      t("Tool", "工具"),
      t("Homebrew · 30-day Δ", "Homebrew · 30 天安装量变化"),
      t("GitHub stars Δ", "GitHub 星标变化"),
    ],
    counters.map((row) => [row.name, difference(row.brew), difference(row.gh)]),
  );
  const catalog = [
    [t("Added", "新增"), added],
    [t("Removed", "移除"), removed],
    [t("Channel or source changes", "渠道或来源变更"), changed],
  ];
  return `<article><p>${t(`${id} · ${leaders} led the Harness Trends Index with ${indexScore(top[0].score)} points among ${total} tools on ${end}.`, `${id} · 截至 ${end}，${leaders} 以 ${indexScore(top[0].score)} 分位列 ${total} 个工具的 HTI 榜首。`)}${staleNote(top.some((r) => r.stale))}</p>
 <p class="caption">${start} — ${end} UTC · ${t("Baseline", "比较基准")} ${baseline}</p>
 <p class="caption">${npmWindowNote(reportData)}</p></article>
 <h2>${t("HTI top 10", "HTI 前十名")}</h2>${rankings}
 <p>${t("Biggest rise", "上升最多")} · ${movers(1)}<br>${t("Biggest fall", "下降最多")} · ${movers(-1)}</p>
 <p class="caption">${movements.length} / ${total} ${t("tools have fresh, matching sources for rank changes. Positive values indicate a rise. ⚠ marks retained data.", "个工具两期来源一致且数据新鲜，可计算排名变化。正数表示名次上升，⚠ 表示沿用旧数据。")}</p>
 ${npmReport(reportData, false)}
 <p class="caption">${t("New packages and changed sources have no comparable previous value or change.", "新增包或来源变更的包缺少可比基准，上期和变化量显示为横线。")}</p>
 <h2>${t("Channel changes", "渠道变化")}</h2>
 <p>${t("Homebrew compares rolling 30-day counts at the two closing dates. GitHub shows net new stars. A dash marks unavailable comparisons.", "Homebrew 取两次期末的滚动 30 天安装量之差，GitHub 取星标净增量。横线表示缺少可比数据。")}</p>
 ${counters.length ? changes : `<p>${t("No comparable counters.", "暂无可比数据。")}</p>`}
 <article><h2>${t("Catalog changes", "目录变化")}</h2>
 ${catalog.map(([label, names]) => `<p>${label} · ${names.join(", ") || t("None", "无")}</p>`).join("")}
 <h2>${t("Sources and citation", "来源与引用")}</h2>
 <p>Harness Trends · ${reportHeading()} · HTI v${htiVersion} · ${method}</p>
 <p>${t("Baseline, closing snapshot and npm series", "基准快照、期末快照及 npm 日序列")} · ${reportSources().map(snapshotLink).join(" · ")}</p>
 <a href="${url("/reports/")}">${t("All reports", "全部报告")} ↗</a></article>`;
}
