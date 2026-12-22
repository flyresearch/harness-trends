"use strict";

// The distribution score is a maximum. Average marginal changes over all
// orders of replacing the tracked percentiles (at most six permutations).
function channelContributions(current, previous) {
  const changes = {};
  const keys = ["npm", "brew", "py"].filter((key) => current.channels[key]);
  const scores = {};
  for (const key of keys) {
    changes[key] = 0;
    scores[key] = previous.channels[key].score;
  }
  function replaceChannels(remaining, probability) {
    const before = Math.max(...Object.values(scores));
    for (const key of remaining) {
      const old = scores[key];
      scores[key] = current.channels[key].score;
      const weight = probability / remaining.length;
      changes[key] +=
        0.6 * weight * (Math.max(...Object.values(scores)) - before);
      replaceChannels(
        remaining.filter((other) => other !== key),
        weight,
      );
      scores[key] = old;
    }
  }
  if (keys.length) replaceChannels(keys, 1);
  for (const key of ["gh", "vs"])
    if (current.channels[key])
      changes[key] =
        0.2 * (current.channels[key].score - previous.channels[key].score);
  return changes;
}

function historicalRankings(current, previous) {
  const metrics =
    typeof module !== "undefined"
      ? require("./metrics")
      : { harnessIndex, comparisonIssue };
  const rank = (snapshot) =>
    metrics.harnessIndex(
      Object.entries(snapshot.products).map(([name, channels]) => ({
        name,
        ...channels,
      })),
    );
  const ranked = rank(current);
  const baseline = previous ? rank(previous) : [];
  const prior = new Map(baseline.map((row) => [row.tool.name, row]));
  const names = new Set(ranked.map((row) => row.tool.name));
  const removed = baseline
    .filter((row) => !names.has(row.tool.name))
    .map((row) => row.tool.name);
  const entries = ranked.map((row) => {
    const old = prior.get(row.tool.name);
    if (!old) return { ...row, issue: previous ? "new" : null };
    const issue = metrics.comparisonIssue(row, old);
    if (issue) return { ...row, issue };
    const ahead = (list, entry) =>
      new Set(
        list
          .filter((peer) => peer.rank < entry.rank)
          .map((peer) => peer.tool.name),
      );
    const before = ahead(baseline, old);
    const after = ahead(ranked, row);
    return {
      ...row,
      previousRank: old.rank,
      movement: old.rank - row.rank,
      gain: Number((row.score - old.score).toFixed(6)),
      contributions: channelContributions(row, old),
      noLongerAhead: [...before].filter((name) => !after.has(name)),
      nowAhead: [...after].filter((name) => !before.has(name)),
    };
  });
  return { entries, removed };
}

function timelineDates(dates, query) {
  const to = query.get("to") ?? dates[0];
  const from = query.get("from") ?? dates[dates.indexOf(to) + 1] ?? "";
  if (!dates.includes(to) || (from && (!dates.includes(from) || from >= to)))
    return { to: dates[0], from: "", invalid: true };
  return { to, from };
}

if (typeof module !== "undefined")
  module.exports = { historicalRankings, timelineDates };
let timeline;
async function loadTimeline(query) {
  if (typeof archiveDates === "undefined" && main.querySelector("h1"))
    throw new Error("Snapshot list unavailable");
  const dates =
    typeof archiveDates === "undefined" ? [data.date] : archiveDates;
  const { to, from, invalid } = timelineDates(dates, query);
  async function read(day) {
    if (!day) return null;
    if (day === data.date) return data;
    const response = await fetch("/dataset/" + day + ".json", {
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("Snapshot HTTP " + response.status);
    const result = await response.json();
    if (result.date !== day) throw new Error("Unexpected snapshot date");
    return result;
  }
  const [current, previous] = await Promise.all([read(to), read(from)]);
  timeline = {
    dates,
    to,
    from,
    invalid,
    npmNote: npmWindowNote({
      baseline: from,
      baselineEnd: previous?.end,
      end: to,
      closingEnd: current.end,
    }),
    ...historicalRankings(current, previous),
  };
}

function timelineContent() {
  const { dates, to, from, invalid, entries, removed } = timeline;
  const options = (selected) =>
    dates
      .map(
        (day) =>
          `<option ${day === selected ? "selected" : ""}>${day}</option>`,
      )
      .join("");
  const tools = new Map(rows.map((tool) => [tool.name, tool]));
  const label = (name) =>
    tools.has(name)
      ? toolLink(tools.get(name))
      : `<span class="retired">${name}</span>`;
  const channels = {
    npm: "npm",
    brew: "Homebrew",
    py: "PyPI",
    gh: "GitHub",
    vs: "VS Code",
  };
  const delta = (value) => {
    if (value == null) return "—";
    const n = Number(value.toFixed(2));
    return `<span class="${n > 0 ? "up" : n < 0 ? "down" : ""}">${signed(n)}</span>`;
  };
  const issues = {
    stale: t("Stale", "旧数据"),
    coverage: t("Sources changed", "来源变更"),
    new: t("New", "新增"),
  };
  const headers = [
    t("Tool", "工具"),
    t("Rank", "名次"),
    "HTI",
    ...(from ? [t("Rank Δ", "名次变化"), "HTI Δ"] : []),
    ...Object.values(channels),
  ];
  const body = entries
    .map((row) => {
      const { name } = row.tool;
      const values = Object.keys(channels).map((key) =>
        from
          ? delta(row.contributions?.[key])
          : indexScore(row.channels[key]?.score ?? null),
      );
      return `<tr id="history-${toolSlug(name)}"><th scope="row">${label(name)}</th><td>#${row.rank}</td><td>${indexScore(row.score)}${row.stale ? " ⚠" : ""}</td>
    ${from ? `<td>${issues[row.issue] ?? delta(row.movement)}</td><td>${delta(row.gain)}</td>` : ""}
    ${values.map((value) => `<td>${value}</td>`).join("")}</tr>`;
    })
    .join("");
  const movements = entries
    .filter((row) => row.nowAhead?.length || row.noLongerAhead?.length)
    .map(
      (row) =>
        `<details><summary>${row.tool.name} · #${row.previousRank} → #${row.rank}</summary>
    ${row.noLongerAhead.length ? `<p>${t("No longer ahead", "本期不再领先")} · ${row.noLongerAhead.join(t(", ", "、"))}</p>` : ""}
    ${row.nowAhead.length ? `<p>${t("Now ahead", "本期排到前面")} · ${row.nowAhead.join(t(", ", "、"))}</p>` : ""}</details>`,
    )
    .join("");
  const changed =
    removed.length ||
    entries.some((row) => ["new", "coverage"].includes(row.issue));
  return `<p class="findings">${t("Explore historical HTI rankings and compare channel contributions between two UTC snapshots.", "查看历史 HTI 排名，比较两个 UTC 快照之间各渠道对得分变化的贡献。")}</p>
  ${invalid ? `<p role="alert" class="down">${t("Invalid dates. Showing the latest ranking. Choose an earlier baseline.", "日期无效，已显示最新榜单。请选择早于榜单日期的基准日。")}</p>` : ""}
  <p class="caption">${timeline.npmNote}</p>
  <form class="date-range" action="${url("/history/")}">
    <label>${t("Baseline", "基准日")}<select name="from"><option value="">${t("Single snapshot", "仅查看单日")}</option>${options(from)}</select></label>
    <label>${t("Ranking date", "榜单日期")}<select name="to">${options(to)}</select></label>
    <button type="submit">${t("View rankings", "查看排名")}</button>
  </form>
  ${dates.length === 1 ? `<p class="caption">${t("Rank changes will appear after the second snapshot.", "第二份快照发布后即可查看名次和得分变化。")}</p>` : ""}
  <h2>${from ? from + " → " : ""}${to} · ${entries.length} ${t("tools", "个工具")}</h2>
  <p>${from ? t("Positive rank changes indicate a rise. Channel columns show contributions to the HTI change in points.", "名次变化为正表示上升。各渠道列显示对 HTI 得分变化的贡献，单位为分。") : t("Channel columns show percentiles within each tracked sample.", "各渠道列显示工具在该渠道样本中的百分位。")}</p>
  ${changed ? `<p class="down">${t("The sample or sources changed. Relative scores can shift even with unchanged counts.", "样本或来源有变化，原始计数不变时相对得分也可能变化。")}</p>` : ""}
  ${removed.length ? `<p>${t("Left the sample", "退出样本")} · ${removed.join(t(", ", "、"))}</p>` : ""}
  <div class="table comparison"><table><thead><tr>${headers.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>
  <p class="caption">${t("A dash marks unavailable values. Stale observations and changed sources exclude a tool from change calculations. Values are rounded independently.", "横线表示缺少可用值。沿用旧数据或来源变更的工具跳过变化计算。各项独立四舍五入。")}</p>
  ${movements ? `<h2>${t("Who moved ahead?", "排名先后变化")}</h2><p>${t("Rank equals one plus the number of tools with a higher HTI. Ties and sample changes can affect these lists.", "名次等于得分更高的工具数量加一。并列和样本进出都会影响以下名单。")}</p>${movements}` : ""}
  <article><h2>${t("How contributions work", "渠道贡献怎么算")}</h2>
  <p>${t("Rankings use HTI v", "排名按 HTI v")}${htiVersion}${t(". GitHub and VS Code each contribute 20% of their percentile change. Distribution takes 60% of the best npm, Homebrew or PyPI percentile. We replace those percentiles one at a time and average each channel’s effect across every order (Shapley values). Changes reflect relative standing, including moves by other tools.", " 重算。GitHub 与 VS Code 各贡献其百分位变化的 20%。分发得分取 npm、Homebrew 和 PyPI 的最高百分位，权重为 60%。逐个替换各渠道的百分位，再对所有替换顺序下的边际贡献取平均（夏普利值）。相对得分也受其他工具变化影响。")}</p>
  <p>${[from, to]
    .filter(Boolean)
    .map((day) => `<a href="/dataset/${day}.json">${day} JSON ↓</a>`)
    .join(
      " · ",
    )} · <a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a></p></article>`;
}

function mountTimeline() {
  main.innerHTML += timelineContent();
  const form = main.querySelector("form");
  const { from, to } = form.elements;
  function updateDates() {
    for (const option of from.options)
      option.disabled = option.value >= to.value;
    if (from.value >= to.value) from.value = "";
  }
  to.onchange = updateDates;
  updateDates();
  const target = document.getElementById(location.hash.slice(1));
  if (target?.matches("tbody tr")) {
    target.classList.add("focus");
    target.scrollIntoView({ block: "center" });
  }
}
