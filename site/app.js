const historyAvailable =
  typeof indexHistory === "object" && indexHistory !== null;
const snapshots = historyAvailable ? indexHistory : {};
const $ = (s) => document.querySelector(s),
  main = $("main"),
  colors = ["#234e50", "#c15b34", "#987223", "#567998", "#944276", "#638934"];
let data,
  rows,
  zh = location.pathname.startsWith("/zh/"),
  indexRows,
  metric = "overall",
  days = 30,
  selected = [],
  selectionWarning = "",
  csv;
const t = (en, cn) => (zh ? cn : en),
  num = (n) => n.toLocaleString("en-US"),
  short = (n) =>
    new Intl.NumberFormat(zh ? "zh-CN" : "en", {
      notation: "compact",
      maximumFractionDigits: 2,
    }).format(n);
const sum = (a) => a.reduce((a, b) => a + b, 0),
  total = (r) => sum(r.npm.value.slice(-days)),
  date = (i) =>
    new Date(Date.parse(data.end) - 86400000 * i).toISOString().slice(0, 10);
function delta(r) {
  if (days * 2 > 365) return "—";
  let before = sum(r.npm.value.slice(-2 * days, -days));
  if (!before) return "—";
  const n = 100 * (total(r) / before - 1);
  return (
    '<span class="' +
    (n < 0 ? "down" : "up") +
    '">' +
    (n >= 0 ? "+" : "") +
    n.toFixed(1) +
    "%</span>"
  );
}
function period() {
  return (
    '<div class="switch">' +
    [7, 30, 90, 365]
      .map(
        (n) =>
          `<button data-days="${n}" class="${days === n ? "active" : ""}">${n == 365 ? t("1Y", "1年") : n + t("D", "天")}</button>`,
      )
      .join("") +
    "</div>"
  );
}
function plot(list) {
  const box = $("#chart");
  if (!box) return;
  const w = box.clientWidth,
    h = 234,
    x = (i) => 8 + (i * (w - 64)) / (days - 1),
    series = list.map((r) => r.npm.value.slice(-days));
  const high = Math.max(1, ...series.flat()),
    step = Math.pow(10, Math.floor(Math.log10(high / 4))),
    max = Math.ceil(high / 4 / step) * step * 4,
    y = (n) => h - 8 - (n / max) * (h - 24);
  let svg = "";
  for (let j = 0; j <= 4; j++) {
    const v = (max * j) / 4;
    svg += `<path d="M8 ${y(v)}H${w - 56}" stroke="#e5ebe8"/><text x="${w - 49}" y="${y(v) + 4}">${short(v)}</text>`;
  }
  const ticks = w < 540 ? 3 : 6;
  for (let j = 0; j <= ticks; j++) {
    const i = Math.round((j * (days - 1)) / ticks);
    svg += `<text x="${x(i)}" text-anchor="${j ? "middle" : "start"}" y="${h + 17}">${date(days - 1 - i).slice(5)}</text>`;
  }
  series.forEach(
    (a, j) =>
      (svg += `<polyline stroke="${colors[j]}" stroke-width="2.3" stroke-linejoin="round" fill="none" points="${a.map((v, i) => x(i) + "," + y(v)).join(" ")}"/><circle cx="${x(days - 1)}" cy="${y(a.at(-1))}" r="4" fill="${colors[j]}"/>`),
  );
  box.innerHTML = `<svg width="100%" viewBox="0 0 ${w} ${h + 24}" role="img" aria-label="${t("Daily downloads", "每日下载量")}">${svg}<path id="guide" stroke="#7d9089" stroke-dasharray="3 3"/></svg><aside hidden></aside>`;
  const tip = box.querySelector("aside");
  box.tabIndex = 0;
  box.setAttribute("role", "slider");
  box.setAttribute("aria-label", t("Daily downloads", "每日下载量"));
  box.setAttribute("aria-valuemin", 0);
  box.setAttribute("aria-valuemax", days - 1);
  let index = Number(box.getAttribute("aria-valuenow") ?? days - 1);
  box.onpointermove = box.onpointerdown = (e) => {
    const fraction =
      (e.clientX - box.getBoundingClientRect().left - 8) / (w - 64);
    show(Math.round(fraction * (days - 1)));
  };
  function show(position) {
    index = Math.max(0, Math.min(days - 1, position));
    $("#guide").setAttribute("d", `M${x(index)} 12V${h - 8}`);
    tip.hidden = false;
    tip.innerHTML =
      date(days - 1 - index) +
      list
        .map((r, j) => `<div>${r.name} <b>${num(series[j][index])}</b></div>`)
        .join("");
    box.setAttribute("aria-valuenow", index);
    box.setAttribute("aria-valuetext", tip.innerText);
    tip.style.left =
      Math.max(
        0,
        Math.min(
          w - tip.offsetWidth,
          x(index) + (x(index) > w / 2 ? -tip.offsetWidth - 8 : 8),
        ),
      ) + "px";
  }
  function hide() {
    tip.hidden = true;
    $("#guide").removeAttribute("d");
  }
  chartKeys(box, () => index, days - 1, show, hide);
  show(index);
  if (document.activeElement !== box) hide();
}
function findTool(id) {
  if (id) return rows.find((r) => r.slug === id || commands[r.slug] === id);
}

function indexTable(tools) {
  const changes = [
    ["week", t("7D rank Δ", "7天名次变化")],
    ["month", t("30D rank Δ", "30天名次变化")],
  ].filter(([key]) =>
    indexRows.some(
      (r) => tools.includes(r.tool) && (r[key] !== null || r[key + "Issue"]),
    ),
  );
  const headings = [
    t("Tool", "工具"),
    t("Overall rank", "综合排名"),
    "HTI",
    t("Coverage", "覆盖"),
    ...dimensions().map(([, label]) => label),
    ...changes.map(([, label]) => label),
  ];
  const body = tools.map((tool) => {
    const entry = indexRows.find((r) => r.tool === tool);
    return `<tr><th scope="row">${toolLink(tool)}</th>
      <td><a href="${rankingURL("overall")}#row-${tool.slug}">#${entry.rank} ↗</a></td>
      <td><b>${indexScore(entry.score)}</b>${entry.stale ? " ⚠" : ""}</td><td>${coverageLabel(entry.coverage)}</td>
      ${dimensions()
        .map(([key]) => `<td>${indexScore(entry[key])}</td>`)
        .join("")}
      ${changes.map(([key]) => `<td>${rankChange(entry, key)}</td>`).join("")}</tr>`;
  });
  return `<section><div class="line"><h2>Harness Trends Index</h2><a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a></div>
    <div class="table comparison"><table><thead><tr>${headings.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${body.join("")}</tbody></table></div>
    <p class="caption">${t("Distribution 60% · Community 20% · Ecosystem 20%. Missing dimensions use 50. Rank changes require a snapshot on the comparison date.", "分发 60% · 社区 20% · 生态 20%。缺失维度计 50 分。名次变化需要对应日期的历史快照。")}</p></section>`;
}

function indexDetail(entry) {
  const scores = dimensions().map(
    ([key, label]) =>
      `<div><small>${label}</small><b>${indexScore(entry[key])}</b></div>`,
  );
  const changes = [
    [7, "week"],
    [30, "month"],
  ].filter(([, key]) => entry[key] !== null || entry[key + "Issue"]);
  return `<section class="index-detail">
    <div class="line"><h2>Harness Trends Index</h2><a href="${rankingURL("overall")}#row-${entry.tool.slug}">#${entry.rank} / ${indexRows.length} ↗</a></div>
    <div class="line"><strong>${indexScore(entry.score)}${entry.stale ? " ⚠" : ""}</strong><span>${t("Coverage", "覆盖度")} ${coverageLabel(entry.coverage)}</span></div>
    <div class="dimensions">${scores.join("")}</div>
    <details class="sensitivity"><summary>${t("How missing data affects rank", "缺失数据如何影响排名")}</summary>
    <p>${t("Each column uses the same fill value for every missing dimension across all tools. Other tools can move past a fully covered tool. HTI v1 uses 50.", "每一列对所有工具的缺失维度统一赋值。即使某工具覆盖完整，其他工具的分数变化也可能影响其排名。HTI v1 采用 50 分。")}</p>
    <div class="dimensions">${[entry.zero, entry, entry.hundred].map(({ score, rank }, i) => `<div><small>${t("Fill", "赋值")} ${i * 50}</small><b>${indexScore(score)}</b><small>#${rank} / ${indexRows.length}</small></div>`).join("")}</div></details>
    <p><a href="${url("/history/")}#history-${entry.tool.slug}">${t("Historical rankings and channel contributions", "历史排名与渠道贡献")} ↗</a></p>
    ${changes.map(([n, key]) => `<p>${n}${t("D rank change", "天名次变化")} ${rankChange(entry, key)}</p>`).join("")}
    <p class="caption">${t("Weights are 60% / 20% / 20%. Missing dimensions score 50.", "权重依次为 60% / 20% / 20%，缺失维度计 50 分。")} <a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a></p>
  </section>`;
}

const pendingHistory = new Map();
function loadSeries(tool) {
  if (!pendingHistory.has(tool.slug)) {
    const request = fetch(historyFiles[tool.slug], {
      signal: AbortSignal.timeout(12000),
    })
      .then((response) => {
        if (!response.ok) throw new Error("History HTTP " + response.status);
        return response.json();
      })
      .then((points) => {
        for (const [day, rank, score, stale] of points) {
          snapshots[day] ??= {};
          snapshots[day][tool.name] = { rank, score, stale };
        }
      })
      .catch((error) => {
        pendingHistory.delete(tool.slug);
        throw error;
      });
    pendingHistory.set(tool.slug, request);
  }
  return pendingHistory.get(tool.slug);
}
function indexSeries(entry) {
  const observations = Object.entries(snapshots)
    .filter(([day, items]) => day < data.date && items[entry.tool.name])
    .map(([day, items]) => [day, items[entry.tool.name]])
    .sort(([a], [b]) => a.localeCompare(b));
  observations.push([data.date, entry]);
  return observations;
}

function rankHistory(entry, name = "") {
  const { tool } = entry;
  const chart = historyChart(entry, name);
  if (typeof historyFiles === "undefined" || !historyFiles[tool.slug])
    return chart;
  const id = "history-" + tool.slug;
  loadSeries(tool)
    .then(() => {
      const target = document.getElementById(id);
      if (target) target.innerHTML = historyChart(entry, name);
    })
    .catch(() => {
      document
        .getElementById(id)
        ?.insertAdjacentHTML(
          "beforeend",
          `<p role="alert">${t("Rank history is incomplete.", "排名历史数据不完整。")}</p>`,
        );
    });
  return `<div id="${id}">${chart}</div>`;
}
function historyChart(entry, name) {
  const observations = indexSeries(entry);
  if (observations.length < 2) return "";
  const first = observations[0][0];
  const span = Date.parse(data.date) - Date.parse(first);
  const bottom = Math.max(2, ...observations.map(([, item]) => item.rank));
  const points = observations.map(([day, item]) => {
    const x = 35 + (730 * (Date.parse(day) - Date.parse(first))) / span;
    const y = 12 + (108 * (item.rank - 1)) / (bottom - 1);
    return {
      x,
      y,
      label:
        day +
        " · #" +
        item.rank +
        " · HTI " +
        indexScore(item.score) +
        (item.stale ? t(" ⚠ Stale", " ⚠ 旧数据") : ""),
      stale: item.stale,
    };
  });
  const title =
    (name ? name + " · " : "") + t("Overall rank history", "综合排名走势");
  return `<section class="rank-history"><h2>${title}</h2>
    <svg viewBox="0 0 780 152" role="img" aria-label="${title}">
    <text x="0" y="17">#1</text><text x="0" y="125">#${bottom}</text>
    <text x="35" y="148">${first}</text><text x="765" y="148" text-anchor="end">${data.date}</text>
    <polyline fill="none" stroke="currentColor" stroke-width="2" points="${points.map((p) => p.x + "," + p.y).join(" ")}"/>
    ${points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="${p.stale ? "var(--accent)" : "currentColor"}"><title>${p.label}</title></circle>`).join("")}
    </svg></section>`;
}

function indexBrief(labels) {
  const leaders = Object.entries(labels).map(([key, label]) => {
    const names = indexRows
      .filter((r) => r.channels[key]?.rank === 1)
      .map((r) => displayName(r.tool));
    return `<a href="${rankingURL(key)}"><small>${label}</small><b>${names.join(", ")}</b></a>`;
  });
  const rising = indexRows
    .filter((r) => r.week > 0)
    .sort((a, b) => b.week - a.week)[0];
  if (rising)
    leaders.push(
      `<a href="${toolURL(rising.tool.slug)}"><small>${t("Biggest 7D rise", "7天名次上升最多")}</small><b>${displayName(rising.tool)} +${rising.week}</b></a>`,
    );
  const top = indexRows
    .filter((r) => r.rank <= 10)
    .map((entry) => {
      const values = indexSeries(entry);
      const first = Date.parse(values[0][0]);
      const span = Date.parse(data.date) - first;
      const line =
        values.length > 1
          ? `<svg viewBox="0 0 100 32" aria-label="${t("HTI history", "HTI 走势")}" role="img"><polyline fill="none" stroke="currentColor" stroke-width="2" points="${values.map(([day, item]) => (100 * (Date.parse(day) - first)) / span + "," + (31 - item.score * 0.3)).join(" ")}"/></svg>`
          : "";
      return `<div class="row"><small>#${entry.rank}</small>${toolLink(entry.tool)}${line}<b>${indexScore(entry.score)}${entry.stale ? " ⚠" : ""}</b></div>`;
    });
  return `<section class="leaders">${leaders.join("")}</section>
    <details><summary>${t("Harness Trends Index · Top 10", "Harness Trends Index · 前十名")}</summary><div class="top-index">${top.join("")}</div></details>`;
}

function setupPicker() {
  const search = $("#picker-search");
  const buttons = document.querySelectorAll("[data-pick]");
  search.oninput = () => {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    buttons.forEach((button, i) => {
      button.hidden = !matchesTool(rows[i], query);
      if (!button.hidden) count++;
    });
    $("#picker-results").textContent = t(
      `${count} matches`,
      `匹配 ${count} 个工具`,
    );
  };
  search.oninput();
}
function comparison(labels, path) {
  const choices = rows.map((tool) => {
    const picked = selected.includes(tool);
    const disabled = picked ? selected.length === 1 : selected.length >= 6;
    return `<button data-pick="${tool.slug}" aria-pressed="${picked}" ${disabled ? "disabled" : ""}>${displayName(tool)}</button>`;
  });
  const channels = Object.keys(labels).filter((key) =>
    selected.some((tool) => tool[key]),
  );
  const headers = channels.map((key) => {
    const label =
      key === "npm" ? t(`npm · ${days} days`, `npm · ${days}天`) : labels[key];
    return `<th scope="col">${label}</th>`;
  });
  const body = selected.map((tool) => {
    const cells = channels.map((key) => {
      const source = tool[key];
      if (!source) return "<td>—</td>";
      const value = key === "npm" ? total(tool) : source.value;
      const asof = key === "npm" ? data.end : source.asof;
      return `<td>${num(value)}<small>${source.error ? "⚠ " : ""}${asof}</small></td>`;
    });
    return `<tr><th scope="row">${toolLink(tool)}</th>${cells.join("")}</tr>`;
  });
  const featured = featuredPairs.some((pair) => pairPath(pair) === path);
  const picker = `<details class="picker" ${featured ? "" : "open"}><summary>${t("Change selection", "调整对比工具")} · ${selected.length}/6</summary>
    <p>${t(`Select up to 6 of ${rows.length} tools. The time range applies only to npm downloads.`, `从 ${rows.length} 个工具中最多选择 6 个。时间范围仅适用于 npm 下载量。`)}</p>
    <input type="search" id="picker-search" aria-controls="picker-choices" aria-label="${t("Search tools", "搜索工具")}" placeholder="${t("Name or command", "名称或命令")}"><small id="picker-results" role="status"></small>
    <section id="picker-choices" class="choices">${choices.join("")}</section></details>`;
  if (!selected.length) return picker;
  return (
    picker +
    `${indexTable(selected)}
    <div class="table comparison"><table><thead><tr><th scope="col">${t("Tool", "工具")}</th>${headers.join("")}</tr></thead><tbody>${body.join("")}</tbody></table></div>
    <p class="caption">${t("Each channel uses its own reporting window. A dash means the channel is untracked.", "各渠道按各自统计周期展示。横线表示未跟踪该渠道。")}</p>`
  );
}

const url = (path) => localized(path, zh);
const withDays = (path) => (days === 30 ? path : path + "?days=" + days);
const toolURL = (slug) => withDays(url(toolPath(slug)));
const rankingURL = (key) => withDays(url(rankingPaths[key]));

function render() {
  const { path, query } = readRoute(location.pathname, location.search);
  renderContent(path, query);
  const custom = path === "/compare/" && !!query.get("compare");
  if (custom && selected.length)
    document.title =
      selected.map(displayName).join(t(" vs ", " 对比 ")) + " · Harness Trends";
  const changed = days !== 30 && (path === rankingPaths.npm || !!$("#chart"));
  if (changed)
    document.title =
      t(`npm · ${days} days`, `npm · ${days} 天`) + " · " + document.title;
  updateMetadata(path, custom, changed);
}
function renderContent(path, q) {
  const person = findTool(q.get("tool"));
  let view = "home";
  if (person) view = "tool";
  else if (q.has("compare")) view = "compare";
  else if (q.has("method")) view = "method";
  else if (Object.values(rankingPaths).includes(path)) view = "rankings";
  else if (path === "/history/") view = "timeline";
  else if (path === htiPath) view = "hti";
  else if (path === "/dataset/") view = "dataset";
  else if (path === "/about/") view = "about";
  else if (path.startsWith(archivePath)) view = "archive";
  else if (path.startsWith("/reports/")) view = "reports";
  const month = path.match(/^\/dataset\/archive\/(\d{4}-\d{2})\/$/)?.[1];
  const comparing = view === "compare";
  const list = (person ? [person] : comparing ? selected : []).filter(
    (tool) => tool.npm,
  );
  const labels = channelLabels();
  const heading = {
    home: t("AI coding agent adoption trends", "AI 编程工具趋势"),
    compare:
      selected.length === 2 || (path !== "/compare/" && comparing)
        ? selected.map(displayName).join(t(" vs ", " 对比 "))
        : t("Compare agents", "工具对比"),
    timeline: t("Historical HTI rankings", "HTI 历史排行榜"),
    reports: view === "reports" ? reportHeading() : "",
    method: t("Methodology", "统计方法"),
    archive: t("Dataset archive", "数据归档") + (month ? " · " + month : ""),
    dataset: t("AI coding agent dataset", "AI 编程工具数据集"),
    about: t("About Harness Trends", "关于 Harness Trends"),
    hti: t("Harness Trends Index (HTI)", "Harness Trends 综合指数（HTI）"),
    rankings:
      metric === "overall"
        ? t("AI coding agent rankings", "AI 编程工具综合排行榜")
        : metric === "momentum"
          ? t("7-day HTI momentum", "7 天 HTI 增长势头")
          : labels[metric] + t(" rankings", "排行榜"),
  };
  const title = person ? displayName(person) : heading[view];
  document.title =
    title +
    (person ? t(" rankings and statistics", " 排名与统计") : "") +
    " · Harness Trends";
  document.documentElement.lang = zh ? "zh-CN" : "en";
  $("#lang").textContent = t("中文", "EN");
  $("#lang").href = localized(path, !zh) + location.search + location.hash;
  $(".logo").href = url("/");
  $("#resources").innerHTML = [
    [htiPath, "HTI"],
    ["/reports/", t("Reports", "趋势报告")],
    ["/dataset/", t("Dataset", "数据集")],
    ["/about/", t("About", "关于")],
  ]
    .map(([path, label]) => `<a href="${url(path)}">${label}</a>`)
    .join("");
  $("nav").innerHTML = [
    ["home", url("/"), t("Market brief", "市场简报")],
    ["rankings", rankingURL("overall"), t("Rankings", "排行榜")],
    ["compare", withDays(url("/compare/")), t("Compare", "对比")],
    ["method", url("/methodology/"), t("Methodology", "统计方法")],
  ]
    .map(
      ([k, u, l]) =>
        `<a class="${view === k ? "current" : ""}" href="${u}">${l}</a>`,
    )
    .join("");
  main.className = "wrap " + view + "Page";
  const evergreen = [
    "method",
    "about",
    "archive",
    "reports",
    "timeline",
  ].includes(view);
  main.innerHTML =
    view === "home"
      ? ""
      : (evergreen
          ? ""
          : `<div class="eyebrow">● &nbsp; ${t("PUBLIC DATA", "公开数据")} &nbsp; / &nbsp; ${t("Updated", "采集于")} ${data.date} UTC</div>`) +
        `<div class="line"><h1>${title}</h1>${view === "method" || !list.length ? "" : period()}</div>`;
  if (!evergreen) {
    if (
      Date.now() - Date.parse(data.date) > 72 * 3600000 ||
      Date.now() - Date.parse(data.end) > 5 * 86400000
    ) {
      main.innerHTML += `<p role="alert" class="down">${t("Delayed update. Check the dates before using this snapshot.", "数据更新延迟，请核对采集日期和下载统计截止日。")}</p>`;
    }
    if (
      typeof dataQuality !== "undefined" &&
      (dataQuality.issues.length ||
        dataQuality.missing.some(
          (day) => Date.parse(data.date) - Date.parse(day) <= 30 * 86400000,
        )) &&
      view !== "dataset"
    ) {
      main.innerHTML += `<p class="down" role="alert"><a href="${url("/dataset/")}#quality">${t("Data quality", "数据质量")} · ${dataQuality.issues.length} ${t("counter flags", "项指标提醒")} · ${dataQuality.missing.length} ${t("missing dates", "个缺失日期")} ↗</a></p>`;
    }
    if (!historyAvailable) {
      main.innerHTML += `<p role="alert" class="down">${t("HTI history is unavailable. Current scores are still available.", "HTI 历史数据暂不可用，当前得分可正常查看。")}</p>`;
    }
    if (rows.some((row) => Object.values(row).some((v) => v.error))) {
      main.innerHTML += `<p role="alert" class="down">${t("⚠ Some sources could not be refreshed. Affected counters show their last observation date.", "⚠ 部分来源更新失败，受影响的指标保留上次成功采集值并标注日期。")}</p>`;
    }
  }
  if (view === "timeline") {
    mountTimeline();
    return;
  }
  if (view === "reports") {
    main.innerHTML += reportContent();
    return;
  }
  if (["archive", "dataset", "about", "hti"].includes(view)) {
    main.innerHTML += referenceContent(view, month);
    return;
  }
  if (view === "home" || view === "rankings") {
    const historyLink = `<a href="${url("/history/")}">${t("Historical rankings", "历史排行榜")}</a>`;
    const monthly = rankings(rows, 30);
    if (view === "home") main.innerHTML += brief(monthly) + indexBrief(labels);
    else
      main.innerHTML +=
        rankingAnswer() + `<div class="channel-links">${historyLink} ↗</div>`;
    main.innerHTML += '<section id="rankings"></section>';
    if (view === "home") mountArea(monthly);
    leaderboard(labels);
    main.insertAdjacentHTML(
      "beforeend",
      `<div class="channel-links">${view === "home" ? historyLink : ""}<a href="${url("/reports/")}">${t("Weekly and monthly reports", "周报与月报")} ↗</a>${Object.entries(
        {
          overall: "HTI",
          ...labels,
          momentum: t("Momentum", "增长势头"),
        },
      )
        .map(([key, label]) => `<a href="${rankingURL(key)}">${label}</a>`)
        .join("")}</div>
      <details><summary>${t("All tools", "全部工具")} · ${rows.length}</summary><section class="directory">${rows.map((r) => toolLink(r)).join("")}</section></details><p class="caption">${t("Snapshot collected", "采集于")} ${data.date} UTC　<a href="https://github.com/flyresearch/harness-trends/commits/main/site/data.json">${t("Data archive", "历史快照")} ↗</a></p>`,
    );
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches("#rankings, tbody tr")) {
      if (target.matches("tr")) target.classList.add("focus");
      target.scrollIntoView({
        block: target.matches("tr") ? "center" : "start",
      });
    }
    return;
  }
  if (view === "method") {
    main.innerHTML += methodology();
    return;
  }
  const entry = indexRows.find((r) => r.tool === person);
  if (comparing) {
    if (selectionWarning)
      main.innerHTML += `<p class="down findings" role="alert">${selectionWarning}</p>`;
    if (selected.length) main.innerHTML += comparisonSummary(labels);
    main.innerHTML += comparison(labels, path);
  } else {
    main.innerHTML +=
      toolSummary(entry) + indexDetail(entry) + rankHistory(entry);
  }
  if (list.length)
    main.innerHTML += `<section><div class="line"><div><div class="muted">${comparing ? t("Selected npm downloads", "所选 npm 下载量") : t("npm downloads", "npm 下载量")}</div><strong>${num(sum(list.map(total)))}</strong></div><div class="muted">${date(days - 1)} — ${data.end}<br>${t("Daily downloads", "每日下载量")} · ${list.length + t(" npm packages", " 个 npm 包")}</div></div><div id="chart"></div><div class="legend">${list.map((r, j) => `<a href="${toolURL(r.slug)}"><i style="background:${colors[j]}"></i>${r.name} <b>${short(total(r))}</b></a>`).join("")}</div></section>`;
  if (person) {
    if (person.brew) {
      const brew = channelRankings(rows, "brew");
      const entry = brew.find((r) => r.tool === person);
      main.innerHTML += `<section class="brew-stat"><div class="line"><h2>${t("Homebrew installs · 30 days", "Homebrew 近 30 天安装量")}</h2><a href="${rankingURL("brew")}#row-${person.slug}">#${entry.rank} / ${brew.length} ↗</a></div><strong>${num(entry.count)}</strong><p>${entry.stale ? "⚠ " : ""}${entry.asof} · ${t("Excludes direct installers and other channels.", "不含官网安装脚本和其他渠道。")}</p></section>`;
    }
    main.innerHTML +=
      "<h2>" +
      t("Sources", "数据来源") +
      `</h2><section><a class="source" href="${projectIdentity(person).url}">${t("Project website", "项目主页")} ↗</a>` +
      Object.entries(labels)
        .filter(([k]) => person[k])
        .map(([k, l]) => {
          const v = person[k];
          const channel = entry.channels[k];
          const rank =
            k === "npm" && days !== 30
              ? rankings(rows, days).find((r) => r.tool === person).rank
              : channel.rank;
          return `<div class="source"><a href="${v.url}">${l} ↗<small>${v.id}</small></a><a href="${rankingURL(k)}#row-${person.slug}">#${rank} ↗</a><b>${num(k === "npm" ? total(person) : v.value)}<small>${v.error ? "⚠ " + t("Stale", "旧数据") : ""} ${k === "npm" ? data.end : v.asof}</small></b></div>`;
        })
        .join("") +
      "</section>";
  } else if (list.length) {
    const all = sum(rows.filter((r) => r.npm).map(total));
    const ranked = rankings(list, days);
    main.innerHTML += `<h2>${t("npm rankings", "npm 排行榜")}</h2><div class="table"><table><thead><tr><th>#</th><th>${t("Tool", "工具")}</th><th>${labels.npm}</th><th>${t("Change", "环比")}</th><th>${t("Share", "份额")}</th></tr></thead><tbody>${ranked.map(({ tool: r, rank }) => `<tr><td>${rank}</td><td>${toolLink(r)}</td><td>${num(total(r))}</td><td>${delta(r)}</td><td>${all ? ((100 * total(r)) / all).toFixed(2) + "%" : "—"}</td></tr>`).join("")}</tbody></table></div><p>${t("Share uses all tracked npm downloads.", "份额按全部跟踪的 npm 包下载量计算。")}</p>`;
  }
  if (comparing && (selected.length === 2 || path.includes("-vs-"))) {
    const histories = selected.map((tool) =>
      indexRows.find((r) => r.tool === tool),
    );
    main.innerHTML += histories
      .map((entry) => rankHistory(entry, displayName(entry.tool)))
      .join("");
  }
  if (person) main.innerHTML += channelAnswers(entry);
  main.innerHTML += pairLinks(person);
  if (comparing) setupPicker();
  plot(list);
  window.onresize = () => plot(list);
}
function handleClick(e) {
  let b = e.target.closest("button");
  if (!b || b.form || b.dataset.sort || b.id === "export") return;
  if (b.dataset.jump) {
    metric = "npm";
    days = 30;
    history.replaceState(null, "", "?view=brief&channel=npm&days=30");
    render();
    const row = $("#row-" + b.dataset.jump);
    row.classList.add("focus");
    row.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    row.querySelector("a").focus({ preventScroll: true });
    return;
  }
  if (b.dataset.days) days = Number(b.dataset.days);
  const q = new URLSearchParams(location.search);
  const search = $("#picker-search")?.value;
  const open = $(".picker")?.open;
  let destination = location.pathname;
  if (b.dataset.pick) {
    selectionWarning = "";
    const r = rows.find((r) => r.slug === b.dataset.pick);
    selected = selected.includes(r)
      ? selected.filter((x) => x !== r)
      : [...selected, r];
    if (days !== 30) q.set("days", days);
    const slugs = selected.map((r) => r.slug);
    const path = comparisonPath(slugs);
    if (path === "/compare/") q.set("compare", slugs.join(","));
    else {
      selected = readRoute(path, "")
        .query.get("compare")
        .split(",")
        .map(findTool);
      q.delete("compare");
    }
    destination = url(path);
    if (days === 30) q.delete("days");
  }
  if (main.classList.contains("homePage")) {
    q.set("channel", metric);
    q.set("view", "brief");
  }
  if (!b.dataset.pick) q.set("days", days);
  history.replaceState(
    null,
    "",
    destination + (q.size ? "?" + q : "") + location.hash,
  );
  render();
  if (open) {
    $(".picker").open = true;
    $("#picker-search").value = search;
    $("#picker-search").oninput();
  }
  if (b.dataset.pick) {
    const button = $(`[data-pick="${b.dataset.pick}"]`);
    (button.disabled ? $("#picker-search") : button).focus({
      preventScroll: true,
    });
  } else if (b.dataset.days)
    $(`[data-days="${days}"]`)?.focus({ preventScroll: true });
}
let snapshot = main.cloneNode(true);
fetch(document.currentScript?.dataset.source || "/data.json", {
  signal: AbortSignal.timeout(12000),
})
  .then((r) => {
    if (!r.ok) throw new Error("Data HTTP " + r.status);
    return r.json();
  })
  .then(async (d) => {
    data = d;
    rows = Object.entries(data.products).map(([name, v]) => ({
      name,
      slug: toolSlug(name),
      ...v,
    }));
    const { query: q, path } = readRoute(location.pathname, location.search);
    if (
      path.startsWith(archivePath) &&
      typeof archiveDates === "undefined" &&
      snapshot.querySelector("h1")
    )
      return;
    indexRows = sensitivity(
      indexChanges(harnessIndex(rows), snapshots, data.date),
    );
    if (
      ["overall", "momentum", "npm", "brew", "gh", "vs", "py"].includes(
        q.get("channel"),
      )
    )
      metric = q.get("channel");
    if ([7, 30, 90, 365].includes(+q.get("days"))) {
      days = +q.get("days");
      if (path === "/" && !q.has("channel")) metric = "npm";
    }
    const requested = q.get("compare");
    const matches = requested
      ? requested.split(",").map((id) => findTool(id.trim()))
      : [];
    const valid = [...new Set(matches.filter(Boolean))];
    selected = valid.slice(0, 6);
    if (matches.some((tool) => !tool))
      selectionWarning = selected.length
        ? t(
            "Some tools were unrecognized. Only matching tools are shown.",
            "部分工具无法识别，仅展示匹配的工具。",
          )
        : t(
            "No tools matched this link. Choose tools below to compare.",
            "链接中的工具均无法识别，请在下方重新选择。",
          );
    if (valid.length > 6)
      selectionWarning += t(
        " Only the first six matching tools are shown.",
        "仅展示前六个匹配的工具。",
      );
    // Shared links from the original single-page dashboard still use query parameters.
    if (path === "/" && document.querySelector('link[rel="canonical"]')) {
      const tool = findTool(q.get("tool"));
      let target;
      if (tool) target = toolPath(tool.slug);
      else if (q.has("compare"))
        target = selectionWarning
          ? "/compare/"
          : comparisonPath(selected.map((r) => r.slug));
      else if (q.has("method")) target = "/methodology/";
      else if (q.get("view") !== "brief" && (q.has("channel") || q.has("days")))
        target = rankingPaths[metric];
      if (target) {
        q.delete("tool");
        q.delete("method");
        q.delete("channel");
        if (target !== "/compare/") q.delete("compare");
        location.replace(url(target) + (q.size ? "?" + q : "") + location.hash);
        return;
      }
    }
    if (path === "/history/") await loadTimeline(q);
    if (!requested) selected = rows.slice(0, 3);
    if (!$("#csv").href) {
      csv = ["tool,channel,date,value,stale"];
      for (const r of rows)
        for (const k of ["npm", "gh", "vs", "py", "brew"]) {
          const v = r[k];
          if (!v) continue;
          if (k === "npm")
            v.value.forEach((n, i) =>
              csv.push([r.name, k, date(364 - i), n, false]),
            );
          else csv.push([r.name, k, v.asof, v.value, !!v.error]);
        }
      $("#csv").href = URL.createObjectURL(
        new Blob([csv.join("\r\n")], { type: "text/csv" }),
      );
    }
    render();
    document.onclick = handleClick;
    snapshot = null;
  })
  .catch((e) => {
    main.replaceWith(snapshot);
    if (!snapshot.querySelector("h1"))
      snapshot.textContent = "Data unavailable · 数据暂不可用";
    else
      snapshot.insertAdjacentHTML(
        "afterbegin",
        `<p class="down" role="alert">${t("Showing the default published snapshot. Custom selections and interactive updates are unavailable.", "当前展示默认快照，自定义选择和交互更新暂不可用。")}</p>`,
      );
    console.error(e);
  });
