const $ = (s) => document.querySelector(s),
  main = $("main"),
  colors = ["#234e50", "#c15b34", "#987223", "#567998", "#944276", "#638934"];
let data,
  rows,
  zh = localStorage.language === "zh",
  metric = "npm",
  days = 30,
  selected = [],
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
  box.innerHTML = `<svg width="100%" height="${h + 24}" role="img" aria-label="${t("Daily downloads", "每日下载量")}">${svg}<path id="guide" stroke="#7d9089" stroke-dasharray="3 3"/></svg><aside hidden></aside>`;
  const tip = $("aside");
  box.onpointermove = (e) => {
    const i = Math.max(
      0,
      Math.min(
        days - 1,
        Math.round(
          ((e.clientX - box.getBoundingClientRect().left - 8) / (w - 64)) *
            (days - 1),
        ),
      ),
    );
    $("#guide").setAttribute("d", `M${x(i)} 12V${h - 8}`);
    tip.hidden = false;
    tip.innerHTML =
      date(days - 1 - i) +
      list
        .map((r, j) => `<div>${r.name} <b>${num(series[j][i])}</b></div>`)
        .join("");
    tip.style.left =
      Math.max(
        0,
        Math.min(
          w - tip.offsetWidth,
          x(i) + (x(i) > w / 2 ? -tip.offsetWidth - 8 : 8),
        ),
      ) + "px";
  };
  box.onpointerleave = () => {
    tip.hidden = true;
    $("#guide").removeAttribute("d");
  };
}
function findTool(id) {
  if (id) return rows.find((r) => r.slug === id || commands[r.slug] === id);
}

function comparison(labels) {
  const choices = rows.map((tool) => {
    const picked = selected.includes(tool);
    const disabled = picked ? selected.length === 1 : selected.length >= 6;
    return `<button data-pick="${tool.slug}" aria-pressed="${picked}" ${disabled ? "disabled" : ""}>${displayName(tool)}</button>`;
  });
  const channels = Object.keys(labels).filter((key) =>
    selected.some((tool) => tool[key]),
  );
  const headers = channels.map((key) => {
    const label = key === "npm" ? t(`npm · ${days} days`, `npm · ${days}天`) : labels[key];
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
  return `<p>${t(`Select up to 6 of ${rows.length} tools. The time range applies only to npm downloads.`, `从 ${rows.length} 个工具中最多选择 6 个。时间范围仅适用于 npm 下载量。`)}</p>
    <section class="choices">${choices.join("")}</section>
    <div class="table comparison"><table><thead><tr><th scope="col">${t("Tool", "工具")}</th>${headers.join("")}</tr></thead><tbody>${body.join("")}</tbody></table></div>
    <p class="caption">${t("Each channel uses its own reporting window. A dash means the channel is untracked.", "各渠道按各自统计周期展示。横线表示未跟踪该渠道。")}</p>`;
}

function render() {
  const q = new URLSearchParams(location.search),
    person = findTool(q.get("tool")),
    view = person
      ? "tool"
      : q.has("compare")
        ? "compare"
        : q.has("method")
          ? "method"
          : "home";
  const comparing = view === "compare";
  const list = (person ? [person] : selected).filter((tool) => tool.npm);
  const labels = {
    npm: t("npm downloads", "npm 下载量"),
    gh: t("GitHub stars", "GitHub 星标"),
    vs: t("VS Code installs", "VS Code 安装量"),
    brew: t("Homebrew · 30d", "Homebrew · 30天"),
    py: t("PyPI · month", "PyPI · 月下载"),
  };
  const title = person
    ? displayName(person)
    : comparing
      ? t("Compare agents", "工具对比")
      : view === "method"
        ? t("Methodology", "统计方法")
        : t("AI coding agents", "AI 编程工具");
  document.title = title + " · Harness Trends";
  document.documentElement.lang = zh ? "zh-CN" : "en";
  $("#lang").textContent = t("中文", "EN");
  $("nav").innerHTML = [
    ["home", "./", t("Market brief", "市场简报")],
    ["rankings", "./#rankings", t("Rankings", "排行榜")],
    ["compare", `?compare&days=${days}`, t("Compare", "对比")],
    ["method", "?method", t("Methodology", "统计方法")],
  ]
    .map(
      ([k, u, l]) =>
        `<a class="${view === k ? "current" : ""}" href="${u}">${l}</a>`,
    )
    .join("");
  main.className = "wrap " + view + "Page";
  main.innerHTML =
    view === "home"
      ? ""
      : `<div class="eyebrow">● &nbsp; ${t("PUBLIC DATA", "公开数据")} &nbsp; / &nbsp; ${t("Updated", "采集于")} ${data.date} UTC</div><div class="line"><h1>${title}</h1>${view === "method" || !list.length ? "" : period()}</div>`;
  if (
    Date.now() - Date.parse(data.date) > 72 * 3600000 ||
    Date.now() - Date.parse(data.end) > 5 * 86400000
  ) {
    main.innerHTML += `<p role="alert" class="down">${t("Delayed update. Check the dates before using this snapshot.", "数据更新延迟，请核对采集日期和下载统计截止日。")}</p>`;
  }
  if (rows.some((row) => Object.values(row).some((v) => v.error))) {
    main.innerHTML += `<p role="alert" class="down">${t("⚠ Some sources could not be refreshed. Affected counters show their last observation date.", "⚠ 部分来源更新失败，受影响的指标保留上次成功采集值并标注日期。")}</p>`;
  }
  if (view === "home") {
    const monthly = rankings(rows, 30);
    main.innerHTML += brief(monthly) + '<section id="rankings"></section>';
    mountArea(monthly);
    leaderboard(labels);
    main.insertAdjacentHTML(
      "beforeend",
      `<details><summary>${t("All tools", "全部工具")} · ${rows.length}</summary><section class="directory">${rows.map((r) => toolLink(r)).join("")}</section></details><p class="caption">${t("Snapshot collected", "采集于")} ${data.date} UTC　<a href="https://github.com/flyresearch/harness-trends/commits/main/site/data.json">${t("Data archive", "历史快照")} ↗</a></p>`,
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
    main.innerHTML += `<article><h2>${t("What counts as a download?", "下载量代表什么？")}</h2><p>${t("The market brief covers 30 days. The chart shows rolling seven-day shares over 90 days, grouping packages outside the top four by 30-day downloads. Rankings use their own selected period. Share Δ measures the change in percentage points. Each mini chart uses its own scale. We sum daily downloads of each listed npm package. Automated builds, updates and repeat installs all contribute. Direct binaries and platform-specific packages are excluded. Sample share divides one package’s total by downloads of all tracked npm packages, even when comparing a subset. It cannot measure active users or market share.", "简报覆盖近 30 天。面积图展示近 90 天的 7 天滚动份额，近 30 天排名前四之外的包合并为其他。排行榜可独立切换周期，份额变化以百分点计，迷你趋势图各自使用独立刻度。汇总所列 npm 主包每日下载量，包括自动构建、更新和重复下载，不含直接下载的二进制文件及平台子包。样本占比分母始终为全部样本主包同期下载总量。无法据此推算活跃用户或真实市场份额。")}</p><p>${t("Change compares the preceding equal period. A dash means no baseline or zero denominator. Daily series use the latest complete npm window. Early zeros may predate a package launch. Registry reporting anomalies can distort trends.", "环比采用前一等长周期。缺少基期或分母为零时显示横线。使用 npm 最近完整窗口，早期零值可能早于包发布。注册表统计异常可能影响趋势。")}</p><h2>${t("Five separate channels", "五个独立渠道")}</h2><p>${t("GitHub stars and Marketplace installs are cumulative counters. Some extensions serve a broader product family. Homebrew counts rolling 30-day installs. Antigravity CLI (agy) uses the antigravity-cli cask. It excludes the IDE, desktop app and direct installers. Compare shows each tool’s tracked channels. Only tools with npm data appear in npm charts and rankings. PyPI uses the PyPI Stats last-month figure. Kimi Code and the legacy Python CLI are tracked separately. We never add these channels together.", "GitHub 星标和扩展市场安装数为累计值，部分扩展覆盖整个产品系列。Homebrew 取近 30 天安装量。Antigravity CLI（agy）仅统计 antigravity-cli，不含 IDE、桌面应用或官网脚本安装。对比页展示各工具已跟踪的渠道。npm 图表和排名仅包含有 npm 数据的工具。PyPI 取 PyPI Stats 上月窗口。Kimi Code 与旧 Python CLI 分列，各渠道独立统计。")}</p><p>${t("Updated daily at 10:21 UTC. An incomplete npm batch blocks publication. Other missing counters retain the last successful observation with its date and a warning. Choose a tool to inspect sources.", "每日 UTC 10:21 计划采集。npm 样本不完整则保留上一版。其他渠道失败时标记旧数据及日期。点击工具名可查原始来源。")}</p><a href="https://github.com/flyresearch/harness-trends/commits/main/site/data.json">${t("Snapshot history", "历史快照")} ↗</a><h2>${t("Product identification", "产品标识")}</h2><p>${t("Harness Trends is independent. Icons identify the tools or their publishers. All marks belong to their respective owners. No endorsement is implied.", "Harness Trends 独立运营。图标用于识别工具或其发布方，商标归各自权利人所有，不代表官方背书。")} <a href="https://github.com/flyresearch/harness-trends/blob/main/ICONS.md">${t("Sources and notices", "图标来源与声明")} ↗</a></p></article>`;
    return;
  }
  if (comparing) main.innerHTML += comparison(labels);
  else main.innerHTML += `<p>${t(`Track distribution across ${rows.length} tools and 5 channels.`, `跟踪 ${rows.length} 个工具、5 个渠道。`)}</p>`;
  if (list.length)
    main.innerHTML += `<section><div class="line"><div><div class="muted">${comparing ? t("Selected npm downloads", "所选 npm 下载量") : t("npm downloads", "npm 下载量")}</div><strong>${num(sum(list.map(total)))}</strong></div><div class="muted">${date(days - 1)} — ${data.end}<br>${t("Daily downloads", "每日下载量")} · ${list.length + t(" npm packages", " 个 npm 包")}</div></div><div id="chart"></div><div class="legend">${list.map((r, j) => `<a href="?tool=${r.slug}&days=${days}"><i style="background:${colors[j]}"></i>${r.name} <b>${short(total(r))}</b></a>`).join("")}</div></section>`;
  if (person) {
    if (person.brew) {
      const brew = channelRankings(rows, "brew");
      const entry = brew.find((r) => r.tool === person);
      main.innerHTML += `<section class="brew-stat"><div class="line"><h2>${t("Homebrew installs · 30 days", "Homebrew 近 30 天安装量")}</h2><a href="?channel=brew#row-${person.slug}">#${entry.rank} / ${brew.length} ↗</a></div><strong>${num(entry.count)}</strong><p>${entry.stale ? "⚠ " : ""}${entry.asof} · ${t("Excludes direct installers and other channels.", "不含官网安装脚本和其他渠道。")}</p></section>`;
    }
    main.innerHTML +=
      "<h2>" +
      t("Sources", "数据来源") +
      "</h2><section>" +
      Object.entries(labels)
        .filter(([k]) => person[k])
        .map(([k, l]) => {
          const v = person[k];
          return `<div class="source"><a href="${v.url}">${l} ↗<small>${v.id}</small></a><b>${num(k === "npm" ? total(person) : v.value)}<small>${v.error ? "⚠ " + t("Stale", "旧数据") : ""} ${k === "npm" ? data.end : v.asof}</small></b></div>`;
        })
        .join("") +
      "</section>";
  } else if (list.length) {
    const all = sum(rows.filter((r) => r.npm).map(total));
    const ranked = list.slice().sort((a, b) => total(b) - total(a));
    main.innerHTML += `<h2>${t("npm rankings", "npm 排行榜")}</h2><div class="table"><table><thead><tr><th>#</th><th>${t("Tool", "工具")}</th><th>${labels.npm}</th><th>${t("Change", "环比")}</th><th>${t("Share", "份额")}</th></tr></thead><tbody>${ranked.map((r, i) => `<tr><td>${i + 1}</td><td>${toolLink(r)}</td><td>${num(total(r))}</td><td>${delta(r)}</td><td>${all ? ((100 * total(r)) / all).toFixed(2) + "%" : "—"}</td></tr>`).join("")}</tbody></table></div><p>${t("Share uses all tracked npm downloads.", "份额按全部跟踪的 npm 包下载量计算。")}</p>`;
  }
  plot(list);
  window.onresize = () => plot(list);
}
document.onclick = (e) => {
  let b = e.target.closest("button");
  if (!b || b.dataset.sort || b.id === "export") return;
  if (b.dataset.jump) {
    metric = "npm";
    days = 30;
    history.replaceState(null, "", "?days=30");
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
  if (b.id === "lang") {
    zh = !zh;
    localStorage.language = zh ? "zh" : "en";
  }
  if (b.dataset.days) days = Number(b.dataset.days);
  if (b.dataset.pick) {
    const r = rows.find((r) => r.slug === b.dataset.pick);
    selected = selected.includes(r)
      ? selected.filter((x) => x !== r)
      : [...selected, r];
  }
  const q = new URLSearchParams(location.search);
  if (q.has("compare")) q.set("compare", selected.map((r) => r.slug).join(","));
  q.set("days", days);
  history.replaceState(null, "", "?" + q + location.hash);
  render();
};
fetch("data.json")
  .then((r) => r.json())
  .then((d) => {
    data = d;
    rows = Object.entries(data.products).map(([name, v]) => ({
      name,
      slug: toolSlug(name),
      ...v,
    }));
    const q = new URLSearchParams(location.search);
    if (["npm", "brew", "gh", "vs", "py"].includes(q.get("channel")))
      metric = q.get("channel");
    if ([7, 30, 90, 365].includes(+q.get("days"))) days = +q.get("days");
    selected = [
      ...new Set(
        (q.get("compare") || "")
          .split(",")
          .map(findTool)
          .filter(Boolean),
      ),
    ].slice(0, 6);
    if (!selected.length) selected = rows.slice(0, 3);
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
    render();
  })
  .catch((e) => {
    main.textContent = "Data unavailable · 数据暂不可用";
    console.error(e);
  });
