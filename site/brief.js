"use strict";
const palette = ["#234e50", "#dc764a", "#dfbd73", "#799f99", "#dcd9d0"];
const prettyDate = (i, full = false) =>
  new Intl.DateTimeFormat(zh ? "zh-CN" : full ? "en-GB" : "en-US", {
    day: "numeric",
    month: full ? "long" : "short",
    year: full ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(new Date(date(i)));
function mountArea(ranked) {
  const container = $("#area");
  const names = [
    ...ranked.slice(0, 4).map((r) => r.tool.name),
    t("Others", "其他"),
  ];
  const legend = names
    .map(
      (name, i) =>
        `<span><u style="background:${palette[i]}"></u>${name}</span>`,
    )
    .join("");
  const series = rollingShares(ranked);
  if (series.includes(null))
    return (container.innerHTML =
      "<p>" + t("Incomplete rolling totals", "滚动统计数据不完整") + "</p>");
  const x = (i) => (i * 774) / 89;
  let top = Array(90).fill(305),
    svg = "";
  for (const [j, color] of palette.entries()) {
    const next = top.map((y, i) => y - 290 * series[i][j]);
    const points = (line) =>
      line.map((y, i) => x(i).toFixed(2) + "," + y.toFixed(2));
    svg += `<polygon points="${points(top).concat(points(next).reverse()).join(" ")}" fill="${color}" stroke="#faf9f4"/>`;
    top = next;
  }
  for (let j = 0; j <= 4; j++) {
    const y = 305 - j * 72.5;
    svg += `<text x="782" y="${y + 4}">${j * 25}%</text><path d="M0 ${y}H774" stroke="white" opacity=".36" stroke-dasharray="3 4"/>`;
  }
  for (const i of [0, 15, 30, 45, 60, 75, 89])
    svg += `<text class="${i % 30 && i !== 89 ? "minor" : ""}" x="${x(i)}" y="332" text-anchor="${!i ? "start" : i === 89 ? "end" : "middle"}">${prettyDate(89 - i)}</text>`;
  container.innerHTML = `<div class="legend">${legend}</div><div class="areaPlot" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="89" aria-label="${t("7-day download share", "7 天滚动下载份额")}"><svg viewBox="0 0 830 346" role="img" aria-label="${t("Rolling download shares over 90 days", "90 天下载份额变化")}">${svg}<path id="cursor" stroke="#1d302e" stroke-dasharray="4 3"/></svg><div class="tip" hidden></div></div>`;
  const box = $(".areaPlot"),
    tip = $(".tip"),
    cursor = $("#cursor");
  let index = 89;
  function show(i) {
    index = Math.max(0, Math.min(89, i));
    const values = series[index].map((v) => (v * 100).toFixed(2) + "%");
    tip.innerHTML =
      date(89 - index) +
      names.map((n, j) => `<div>${n} <b>${values[j]}</b></div>`).join("");
    box.setAttribute("aria-valuenow", index);
    box.setAttribute("aria-valuetext", tip.innerText);
    cursor.setAttribute("d", `M${x(index)} 15V305`);
    tip.hidden = false;
    tip.style.left =
      (index > 44 ? 0 : box.clientWidth - tip.offsetWidth) + "px";
  }
  function hide() {
    tip.hidden = true;
    cursor.removeAttribute("d");
  }
  box.onpointermove = box.onpointerdown = (e) =>
    show(
      Math.round(
        (((e.clientX - box.getBoundingClientRect().left) * 830) /
          box.clientWidth /
          774) *
          89,
      ),
    );
  chartKeys(box, () => index, 89, show, hide);
  show(89);
  hide();
}
function chartKeys(box, current, last, show, hide) {
  box.onpointerleave = box.onblur = hide;
  box.onfocus = () => show(current());
  box.onkeydown = (e) => {
    if (e.key === "Escape") return hide();
    const target = {
      ArrowRight: current() + 1,
      ArrowLeft: current() - 1,
      Home: 0,
      ArrowUp: current() + 1,
      ArrowDown: current() - 1,
      End: last,
    }[e.key];
    if (target !== undefined) {
      e.preventDefault();
      show(target);
    }
  };
}
function brief(ranked) {
  const [leader, second, third] = ranked;
  const top = ranked.slice(0, 3);
  const pct = sum(top.map((x) => x.share)).toFixed(1) + "%";
  const count = short(sum(top.map((x) => x.count))),
    all = short(sum(ranked.map((x) => x.count)));
  const names = new Intl.ListFormat(zh ? "zh-CN" : "en").format(
    top.map((x) => x.tool.name),
  );
  const best = ranked.reduce((a, b) => (a.points > b.points ? a : b));
  const extra =
    best.points > 0
      ? t(
          ` ${best.tool.name} gained the most share, up ${best.points.toFixed(2)} points.`,
          ` ${best.tool.name} 份额增幅最大，上升 ${best.points.toFixed(2)} 个百分点。`,
        )
      : "";
  const title = t(
    `The top three account for <i>${pct}</i> of downloads.`,
    `前三名占样本下载量的 <i>${pct}</i>。`,
  );
  const summary = t(
    `${names} together drew ${count} of ${all} npm downloads.`,
    `过去 30 天，${names} 合计下载 ${count} 次，样本总下载量为 ${all} 次。`,
  );
  const gap = second.count - third.count,
    old = Math.abs(second.previous - third.previous);
  const mover = ranked
    .slice(3)
    .sort(
      (a, b) =>
        b.oldRank - b.rank - (a.oldRank - a.rank) ||
        (b.growth ?? -Infinity) - (a.growth ?? -Infinity),
    )[0];
  const notes = [
    [
      leader,
      t(
        `${leader.tool.name} leads at ${leader.share.toFixed(2)}%`,
        `${leader.tool.name} 以 ${leader.share.toFixed(2)}% 领先`,
      ),
      t(
        `The top package recorded ${short(leader.count)} downloads in 30 days. Its share changed by ${points(leader.points)}.`,
        `近 30 天下载量为 ${short(leader.count)} 次，份额变化为 ${points(leader.points)}。`,
      ),
    ],
    [
      third,
      t(
        gap < old
          ? `${third.tool.name} closes the gap`
          : `${third.tool.name} ranks #${third.rank}`,
        gap < old
          ? `${third.tool.name} 缩小差距`
          : `${third.tool.name} 排名第 ${third.rank} 名`,
      ),
      t(
        `The gap between ${second.tool.name} and ${third.tool.name} went from ${short(old)} to ${short(gap)} downloads.`,
        `${second.tool.name} 和 ${third.tool.name} 的下载量差距由 ${short(old)} 次变为 ${short(gap)} 次。`,
      ),
    ],
    [
      mover,
      t(
        `${mover.tool.name} ${mover.oldRank > mover.rank ? "rises to" : "at"} No. ${mover.rank}`,
        `${mover.tool.name} ${mover.oldRank > mover.rank ? "升至" : "位列"}第 ${mover.rank} 名`,
      ),
      t(
        `Downloads reached ${short(mover.count)} in 30 days. ${mover.growth === null ? "" : `Growth was ${mover.growth.toFixed(1)}%.`}`,
        `近 30 天下载量达 ${short(mover.count)} 次${mover.growth === null ? "" : `，环比 ${mover.growth.toFixed(1)}%`}。`,
      ),
    ],
  ];
  return `<div class="line mast tag"><span>${t("Market brief", "市场简报")}　 /　 ${prettyDate(0, true)}</span><span>${ranked.length} ${t("npm packages　 ·　 30-day review", "个 npm 包　 ·　 近 30 天")}</span></div>
 <h1>${title}</h1><p class="dek">${summary + extra}</p>
 <div class="report"><section><div class="line"><h2>${t("How download share is shifting", "下载份额走势")}</h2><small>${t("90 days　 ⁄　 7-day rolling share", "近 90 天　 ⁄　 7 天滚动份额")}</small></div><div id="area"></div></section>
 <section class="notes"><div class="tag">${t("Signals to watch", "值得关注")}</div>${notes.map(([r, h, p], i) => `<button class="note" data-jump="${r.tool.slug}"><small>0${i + 1}</small><span><strong>${h}</strong><span>${p}</span></span></button>`).join("")}</section></div>`;
}
const points = (n) =>
  n === null ? "—" : (n > 0 ? "+" : "") + n.toFixed(2) + t(" pp", " 个百分点");
function growth(n) {
  return n === null
    ? "—"
    : `<b class="${n < 0 ? "down" : "up"}">${n > 0 ? "+" : ""}${n.toFixed(1)}%</b>`;
}
function spark(r) {
  const a = r.tool.npm.value.slice(-30),
    lo = Math.min(...a),
    range = Math.max(...a) - lo || 1;
  const coords = a
    .map(
      (v, i) =>
        `${((i * 106) / 29).toFixed(1)},${(27 - ((v - lo) / range) * 25).toFixed(1)}`,
    )
    .join(" ");
  const color = a.at(-1) < a[0] ? "#bc583a" : "#24735e";
  return `<svg aria-hidden="true" width="106" height="29"><polygon points="0,29 ${coords} 106,29" fill="${color}" opacity=".08"/><polyline points="${coords}" stroke="${color}" stroke-width="1.7" fill="none"/></svg>`;
}
// The legacy CLI shares the Kimi brand. Keep its version in the visible label.
const pngIcons = new Set(["aider", "gemini-cli", "kimi-code", "qwen-code"]);
function toolSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-$/, "");
}
function iconPath(slug) {
  const key = slug === "kimi-cli-legacy" ? "kimi-code" : slug;
  const ext = pngIcons.has(key) ? "png" : "svg";
  return `icons/${key}.${ext}`;
}
const commands = {
  "antigravity-cli": "agy",
  "cursor-cli": "cursor-agent",
  "kiro-cli": "kiro-cli",
  "grok-build": "grok",
  "goose-cli": "goose",
  "devin-cli": "devin",
  "muse-code": "muse",
  junie: "junie",
};
function matchesTool(tool, query) {
  return [
    tool.name,
    tool.slug,
    commands[tool.slug],
    tool.brew?.id,
    tool.npm?.id,
  ].some((value) => value?.toLowerCase().includes(query));
}
function displayName(tool) {
  return tool.slug === "antigravity-cli" ? tool.name + " (agy)" : tool.name;
}
if (typeof module !== "undefined")
  module.exports = {
    toolSlug,
    iconPath,
    matchesTool,
    channelRankings: require("./metrics").channelRankings,
  };
function toolLink(r) {
  return `<a class="tool" href="${toolURL(r.slug)}"><img class="ico" src="/${iconPath(r.slug)}" width="29" height="29" alt="">${displayName(r)}</a>`;
}
const indexScore = (value) => (value === null ? "—" : value.toFixed(1));
const signed = (value) =>
  value === null ? "—" : (value > 0 ? "+" : "") + value;
function rankChange(row, key) {
  const issue = row[key + "Issue"];
  if (issue === "stale") return t("⚠ Stale", "⚠ 旧数据");
  if (issue === "coverage") return t("Sources changed", "来源变更");
  return signed(row[key]);
}

function dimensions() {
  return [
    ["distribution", t("Distribution", "分发")],
    ["community", t("Community", "社区")],
    ["ecosystem", t("Ecosystem", "生态")],
  ];
}

function coverageLabel(count) {
  const labels = t(
    ["None", "Limited", "Partial", "Full"],
    ["无", "有限", "部分", "完整"],
  );
  return labels[count] + " · " + count + "/3";
}

function npmWindows() {
  function baseline(days) {
    const day = new Date(Date.parse(data.date) - days * 86400000)
      .toISOString()
      .slice(0, 10);
    return Object.values(snapshots[day] ?? {})[0]?.npmEnd ?? null;
  }
  return {
    npm_end: data.end,
    npm_end_7d: baseline(7),
    npm_end_30d: baseline(30),
  };
}

function leaderboard(labels) {
  const npm = metric === "npm";
  const overall = metric === "overall";
  const movers = metric === "momentum";
  const options = {
    overall: t("Overall · HTI", "综合排名 · HTI"),
    momentum: t("Momentum · 7D", "增长势头 · 7天"),
    ...labels,
  };
  let items;
  if (overall) items = indexRows;
  else if (movers) items = momentum(indexRows);
  else items = npm ? rankings(rows, days) : channelRankings(rows, metric);
  const cols = [
    ["rank", "#", (r) => r.rank],
    ["agent", t("Agent", "工具"), (r) => r.tool.name, (r) => toolLink(r.tool)],
  ];
  const week = [
    "rank_change_7d",
    t("7D rank Δ", "7天名次变化"),
    (r) => r.week,
    (r) => rankChange(r, "week"),
  ];
  let caption;
  if (overall) {
    cols.push(
      [
        "hti",
        "HTI",
        (r) => r.score,
        (r) => `<b>${indexScore(r.score)}</b>${r.stale ? " ⚠" : ""}`,
      ],
      [
        "coverage",
        t("Coverage", "覆盖"),
        (r) => r.coverage,
        (r) => coverageLabel(r.coverage),
      ],
      ...dimensions().map(([key, label]) => [
        key,
        label,
        (r) => r[key],
        (r) => indexScore(r[key]),
      ]),
      week,
      [
        "rank_change_30d",
        t("30D rank Δ", "30天名次变化"),
        (r) => r.month,
        (r) => rankChange(r, "month"),
      ],
      ["score_fill_0", "", (r) => r.zero.score],
      ["rank_fill_0", "", (r) => r.zero.rank],
      ["score_fill_100", "", (r) => r.hundred.score],
      ["rank_fill_100", "", (r) => r.hundred.rank],
      ["issue_7d", "", (r) => r.weekIssue],
      ["issue_30d", "", (r) => r.monthIssue],
      ["stale", "", (r) => r.stale],
    );
    caption = t(
      "HTI scores distribution (60%), community (20%) and ecosystem (20%). Coverage counts observed dimensions. Missing dimensions contribute 50 points each before weighting. Positive rank changes indicate a rise.",
      "HTI 按分发 60%、社区 20%、生态 20% 加权。覆盖度表示有数据的维度数，缺失维度以 50 分参与加权。名次变化为正表示上升。",
    );
  } else if (movers) {
    cols.push(
      [
        "hti_change_7d",
        t("7D HTI Δ", "7天分差"),
        (r) => r.score,
        (r) => signed(r.score.toFixed(2)),
      ],
      [
        "hti",
        "HTI",
        (r) => r.current,
        (r) => indexScore(r.current) + (r.stale ? " ⚠" : ""),
      ],
      ["overall", t("Overall rank", "综合排名"), (r) => r.overall],
      week,
      ["stale", "", (r) => r.stale],
    );
    caption = t(
      "Ranked by the change in HTI points since seven days ago. Both dates require fresh counters and matching channels.",
      "按 HTI 较 7 天前的分数变化排名，仅包含两天均成功刷新且渠道一致的工具。",
    );
  } else {
    cols.push([
      "count",
      npm ? t("Downloads", "下载量") : labels[metric],
      (r) => r.count,
      (r) => num(r.count),
    ]);
  }
  if (npm) {
    if (days !== 7)
      cols.push([
        "week",
        t("7D growth", "7天增长"),
        (r) => r.week,
        (r) => growth(r.week),
      ]);
    if (days !== 365)
      cols.push([
        "growth",
        t(days + "D growth", days + "天增长"),
        (r) => r.growth,
        (r) => growth(r.growth),
      ]);
    cols.push([
      "share",
      t("Share", "份额"),
      (r) => r.share,
      (r) =>
        r.share === null
          ? "—"
          : `<em><u style="width:${Math.min(100, r.share * 2)}%"></u></em>${r.share.toFixed(2)}%`,
    ]);
    if (days !== 365)
      cols.push([
        "points",
        t("Share Δ", "份额变化"),
        (r) => r.points,
        (r) => points(r.points),
      ]);
    cols.push(["trend", t("30D trend", "30天趋势"), null, spark]);
  } else if (!overall && !movers)
    cols.push(
      [
        "asof",
        t("As of", "采集日期"),
        (r) => r.asof,
        (r) => (r.stale ? "⚠ " : "") + r.asof,
      ],
      ["stale", "", (r) => r.stale],
    );
  const shown = cols.filter(([key, label]) => {
    if (!label) return false;
    if (key === "rank_change_7d")
      return items.some((r) => r.week !== null || r.weekIssue);
    if (key === "rank_change_30d")
      return items.some((r) => r.month !== null || r.monthIssue);
    return true;
  });
  const root = $("#rankings");
  root.innerHTML = `<div class="line rank-heading"><div class="row"><h2>${t("Agent rankings", "工具排行榜")}</h2><small id="count"></small></div><div class="row"><input type="search" placeholder="${t("Search all agents", "搜索全部工具")}" aria-label="${t("Search all agents", "搜索全部工具")}"><button id="export">${t("Export CSV", "导出 CSV")} ↓</button></div></div>
 <div class="line controls"><select id="channel" aria-label="${t("Channel", "统计渠道")}">${Object.entries(
   options,
 )
   .map(
     ([k, l]) =>
       `<option value="${k}" ${metric === k ? "selected" : ""}>${l}</option>`,
   )
   .join(
     "",
   )}</select>${npm ? period() : ""}${overall ? `<select id="coverage" aria-label="${t("Minimum coverage", "最低覆盖度")}"><option value="0">${t("All levels", "全部覆盖度")}</option><option value="2">${t("At least 2/3", "至少 2/3")}</option><option value="3">${t("Full · 3/3", "完整 3/3")}</option></select>` : ""}</div>
 <div id="other-matches" aria-live="polite" hidden></div>
 <div class="table"><table><thead><tr>${shown.map(([key, label, get]) => `<th class="${key}" scope="col">${get ? `<button data-sort="${key}">${label}</button>` : label}</th>`).join("")}</tr></thead><tbody></tbody></table></div>
 <p id="empty" hidden>${movers && !items.length ? t("No comparable data from seven days ago.", "暂无可与 7 天前对比的数据。") : t("No matching agents", "没有匹配的工具")}</p>
 <p class="caption">${caption || (npm ? date(days - 1) + " — " + data.end + " · " + t("Share uses all tracked npm downloads. Counts include updates and automation, so they cannot measure unique users.", "份额按全部样本包下载量计算，包含更新和自动化请求，无法代表独立用户数。") : metric === "brew" ? t("Homebrew installs over 30 days. Direct installers and other distribution channels are excluded.", "仅统计 Homebrew 近 30 天安装量，不含官网安装脚本及其他渠道。") : t("Counters use each source’s reporting window.", "各指标按来源自身的统计窗口展示。"))} <a href="${url("/methodology/")}">${t("Methodology", "统计方法")} ↗</a></p>`;
  const params = new URLSearchParams(location.search);
  const search = root.querySelector("input");
  search.value = params.get("q") || "";
  const coverage = $("#coverage");
  if (coverage && ["2", "3"].includes(params.get("coverage")))
    coverage.value = params.get("coverage");
  let sort = shown.some(([key, , get]) => get && key === params.get("sort"))
      ? params.get("sort")
      : cols[2][0],
    asc = sort === params.get("sort") && params.get("order") === "asc",
    visible = [];
  function draw() {
    const query = search.value.trim().toLowerCase();
    const get = cols.find((c) => c[0] === sort)[2];
    visible = items
      .filter(
        (r) =>
          (!coverage || r.coverage >= Number(coverage.value)) &&
          matchesTool(r.tool, query),
      )
      .sort((a, b) => {
        const x = get(a),
          y = get(b);
        if (x === null || y === null)
          return Number(x === null) - Number(y === null);
        return (
          (asc ? 1 : -1) * (typeof x === "string" ? x.localeCompare(y) : x - y)
        );
      });
    $("#count").textContent = visible.length + t(" tracked", " 个工具");
    const elsewhere =
      query && !overall && !movers
        ? rows.filter((r) => !r[metric] && matchesTool(r, query))
        : [];
    const other = $("#other-matches");
    other.hidden = !elsewhere.length;
    other.innerHTML = elsewhere.length
      ? `<small>${t("Found in other channels", "在其他渠道找到")}</small>` +
        elsewhere
          .map((tool) => {
            const channel = ["brew", "npm", "gh", "vs", "py"].find(
              (k) => tool[k],
            );
            return `<div class="line">${toolLink(tool)}<a href="${rankingURL(channel)}#row-${tool.slug}">${labels[channel]} ↗</a></div>`;
          })
          .join("")
      : "";
    $(".table").hidden = !visible.length;
    $("#empty").hidden = !!visible.length || !!elsewhere.length;
    $("#export").disabled = !visible.length;
    root
      .querySelectorAll("th")
      .forEach((h) =>
        h.className === sort
          ? h.setAttribute("aria-sort", asc ? "ascending" : "descending")
          : h.removeAttribute("aria-sort"),
      );
    $("tbody").innerHTML = visible
      .map(
        (r) =>
          `<tr id="row-${r.tool.slug}">${shown.map(([key, , get, format]) => `<td class="${key}">${(format || get)(r)}</td>`).join("")}</tr>`,
      )
      .join("");
  }
  draw();
  function update() {
    const query = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries({
      q: search.value,
      sort,
      order: asc ? "asc" : "desc",
      coverage: coverage?.value,
    })) {
      if (value && (key !== "coverage" || value !== "0")) query.set(key, value);
      else query.delete(key);
    }
    history.replaceState(null, "", "?" + query + location.hash);
    const { path } = readRoute(location.pathname, location.search);
    $("#lang").href = localized(path, !zh) + location.search + location.hash;
    draw();
    updateMetadata(path, false, path === rankingPaths.npm && days !== 30);
  }
  search.oninput = update;
  if (coverage) coverage.onchange = update;
  root.querySelectorAll("[data-sort]").forEach(
    (b) =>
      (b.onclick = () => {
        const key = b.dataset.sort;
        asc = key === sort ? !asc : ["rank", "agent", "overall"].includes(key);
        sort = key;
        update();
      }),
  );
  $("#channel").onchange = (e) => {
    metric = e.target.value;
    const params = new URLSearchParams(location.search);
    params.delete("channel");
    if (days === 30) params.delete("days");
    else params.set("days", days);
    if (main.classList.contains("rankingsPage")) {
      location.assign(
        url(rankingPaths[metric]) +
          (params.size ? "?" + params : "") +
          "#rankings",
      );
      return;
    }
    params.set("view", "brief");
    params.set("channel", metric);
    history.replaceState(null, "", "?" + params + "#rankings");
    $("#lang").href = localized("/", !zh) + location.search + location.hash;
    leaderboard(labels);
    updateMetadata("/", false, false);
  };
  $("#export").onclick = () => {
    const fields = cols.filter((c) => c[2]);
    const header = fields.map(
      ([k]) =>
        ({
          week: "growth_7d_pct",
          growth: "growth_" + days + "d_pct",
          share: "sample_share_pct",
          points: "share_delta_pp",
          count: npm ? "downloads_" + days + "d" : metric,
        })[k] || k,
    );
    const lines = [header, ...visible.map((r) => fields.map((c) => c[2](r)))];
    if (overall || movers || npm) {
      const windows = npm ? { npm_end: data.end } : npmWindows();
      header.push(...Object.keys(windows));
      for (const line of lines.slice(1)) line.push(...Object.values(windows));
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([lines.map((line) => line.join(",")).join("\r\n")], {
        type: "text/csv",
      }),
    );
    link.download =
      "rankings-" + metric + "-" + (npm ? data.end : data.date) + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
