"use strict";

function npmWindowNote({
  baseline,
  baselineEnd,
  end,
  closingEnd,
  source,
  sourceEnd,
}) {
  function observation(day, cutoff) {
    const lag = (Date.parse(day) - Date.parse(cutoff)) / 86400000;
    return t(
      `${day} snapshot through ${cutoff} (lag in days: ${lag})`,
      `${day} 快照截至 ${cutoff}（滞后 ${lag} 天）`,
    );
  }
  const notes = [];
  if (baseline) notes.push(observation(baseline, baselineEnd));
  notes.push(observation(end, closingEnd));
  if (baseline) {
    const step = (Date.parse(closingEnd) - Date.parse(baselineEnd)) / 86400000;
    notes.push(
      step === 0
        ? t("Same cutoff", "两期截止日相同")
        : t(`Cutoff shift in days: ${step}`, `截止日变化 ${step} 天`),
    );
  }
  if (source)
    notes.push(
      t("Report totals use ", "报告下载量取自 ") +
        observation(source, sourceEnd),
    );
  return "HTI · npm UTC · " + notes.join(" · ");
}

function projectIdentity(tool) {
  const projects = {
    amp: ["https://ampcode.com"],
    pi: ["https://pi.dev"],
    "antigravity-cli": [
      "https://antigravity.google/docs/getting-started/?tab=cli",
      "Google",
    ],
    "cursor-cli": ["https://cursor.com/blog/cli", "Cursor"],
    "kiro-cli": ["https://kiro.dev/docs/cli/installation/"],
    "grok-build": ["https://grok.com/product/build", "xAI"],
    "devin-cli": ["https://docs.devin.ai/cli", "Cognition"],
    "muse-code": ["https://dev.meta.ai/products/muse-code", "Meta"],
    junie: [null, "JetBrains"],
    codex: [null, "OpenAI"],
    "claude-code": [null, "Anthropic"],
    "gemini-cli": [null, "Google"],
  };
  const [website, publisher] = projects[tool.slug] || [];
  const repo = tool.gh && "https://github.com/" + tool.gh.id;
  const url = website || repo;
  const sameAs = [
    repo,
    tool.py && "https://pypi.org/project/" + tool.py.id + "/",
    tool.npm && "https://www.npmjs.com/package/" + tool.npm.id,
    tool.brew && tool.brew.url.replace("/api/", "/").replace(/\.json$/, ""),
  ].filter((link) => link && link !== url);
  return {
    url,
    sameAs: sameAs.length ? sameAs : undefined,
    publisher: publisher
      ? { "@type": "Organization", name: publisher }
      : undefined,
    operatingSystem: tool.brew?.url.includes("/cask/") ? "macOS" : undefined,
  };
}

function channelLabels() {
  return {
    npm: t("npm downloads", "npm 下载量"),
    gh: t("GitHub stars", "GitHub 星标"),
    vs: t("VS Code installs", "VS Code 安装量"),
    brew: t("Homebrew installs · 30d", "Homebrew 安装量 · 30天"),
    py: t("PyPI · month", "PyPI · 月下载量"),
  };
}

function observationLabel(key, day, windowDays) {
  const label = {
    npm: t(
      `npm downloads over ${windowDays} days`,
      `近 ${windowDays} 天 npm 下载量`,
    ),
    brew: t("Homebrew installs over 30 days", "近 30 天 Homebrew 安装量"),
    gh: t("GitHub stars", "GitHub 星标数"),
    vs: t("VS Code installs", "VS Code 安装量"),
    py: t("PyPI downloads in the last-month window", "PyPI 月下载量"),
  }[key];
  return t(label + " as of " + day, "截至 " + day + " 的" + label);
}
function staleNote(stale) {
  return stale ? t(" (includes stale data)", "（含旧数据）") : "";
}
function answer(question, text, source = "/dataset/" + data.date + ".json") {
  return `<div class="answer"><h3>${question}</h3><p class="findings">${text} <a href="${source}">${t("Source", "来源")} ↗</a></p></div>`;
}

function toolSummary(entry) {
  const name = displayName(entry.tool);
  const npm = entry.tool.npm;
  let trend = "";
  if (npm) {
    const baseline = windowTotal(npm.value, days, days);
    if (baseline) {
      const change = (100 * (total(entry.tool) / baseline - 1)).toFixed(1);
      trend = t(
        ` The ${days}-day npm download change was ${change}% compared with the previous ${days} days.`,
        `npm 下载量较前 ${days} 天变化 ${change}%。`,
      );
    }
  }
  return answer(
    t(
      `Where does ${name} rank in the Harness Trends Index?`,
      `${name} 的 HTI 排名是多少？`,
    ),
    t(
      `On ${data.date}, ${name} ranked #${entry.rank} of ${rows.length} with ${indexScore(entry.score)}/100 HTI points across ${entry.coverage} of 3 dimensions${staleNote(entry.stale)}.`,
      `${data.date}，${name} 在 ${rows.length} 个工具中排名第 ${entry.rank}，HTI 得分 ${indexScore(entry.score)}/100，覆盖 ${entry.coverage}/3 个维度${staleNote(entry.stale)}。`,
    ) + trend,
  );
}

function channelAnswers(entry) {
  const name = displayName(entry.tool);
  const questions = {
    npm: t(
      `How many npm downloads did ${name} record in ${days} days?`,
      `${name} 近 ${days} 天的 npm 下载量是多少？`,
    ),
    brew: t(
      `How many Homebrew installs did ${name} record in 30 days?`,
      `${name} 近 30 天的 Homebrew 安装量是多少？`,
    ),
    gh: t(
      `How many GitHub stars does ${name} have?`,
      `${name} 有多少 GitHub 星标？`,
    ),
    vs: t(
      `How many installs does the tracked VS Code extension for ${name} have?`,
      `${name} 对应的 VS Code 扩展有多少次安装？`,
    ),
    py: t(
      `How many monthly PyPI downloads did ${name} record?`,
      `${name} 的 PyPI 月下载量是多少？`,
    ),
  };
  const facts = Object.entries(entry.channels).map(([key, channel]) => {
    const source = entry.tool[key];
    const value = key === "npm" ? total(entry.tool) : source.value;
    const rank =
      key === "npm" && days !== 30
        ? rankings(rows, days).find((r) => r.tool === entry.tool).rank
        : channel.rank;
    const label = observationLabel(
      key,
      key === "npm" ? data.end : source.asof,
      days,
    );
    const count = rows.filter((r) => r[key]).length;
    const fact = t(
      `${name} recorded ${num(value)} ${label}, ranking #${rank} of ${count} tools${staleNote(source.error)}`,
      `${name} ${label}为 ${num(value)}，在 ${count} 个工具中排名第 ${rank}${staleNote(source.error)}`,
    );
    return answer(questions[key], fact + t(".", "。"), source.url);
  });
  if (entry.tool.slug === "antigravity-cli" && entry.tool.brew)
    facts.push(
      answer(
        t(
          "What does the agy install count include?",
          "agy 安装量的统计范围是什么？",
        ),
        t(
          "Homebrew counts the antigravity-cli cask over 30 days. The IDE, desktop app and direct installer use separate distribution paths.",
          "统计 Homebrew 的 antigravity-cli 软件包近 30 天安装量。IDE、桌面应用及官网安装脚本单独分发，均不计入。",
        ),
        entry.tool.brew.url,
      ),
    );
  return `<section><h2>${t("Channel questions", "渠道常见问题")}</h2>${facts.join("")}</section>`;
}

function rankingAnswer() {
  const question = {
    overall: t(
      "Which coding agent leads the Harness Trends Index?",
      "哪个 AI 编程工具的 HTI 得分最高？",
    ),
    npm: t(
      `Which coding agent led npm downloads over ${days} days?`,
      `近 ${days} 天哪个工具的 npm 下载量最高？`,
    ),
    brew: t(
      "Which tool led Homebrew installs over 30 days?",
      "近 30 天哪个工具的 Homebrew 安装量最高？",
    ),
    gh: t(
      "Which tracked repository has the most GitHub stars?",
      "哪个被跟踪的仓库拥有最多 GitHub 星标？",
    ),
    vs: t(
      "Which tracked VS Code extension has the most installs?",
      "哪个被跟踪的 VS Code 扩展安装量最高？",
    ),
    py: t(
      "Which tool led monthly PyPI downloads?",
      "哪个工具的 PyPI 月下载量最高？",
    ),
    momentum: t(
      "Which tool had the largest seven-day HTI change?",
      "哪个工具的 7 天 HTI 分差最高？",
    ),
  };
  return answer(
    question[metric],
    rankingSummary(),
    metric === "momentum" ? "/dataset/history.json" : undefined,
  );
}

function comparisonSummary(labels) {
  const entries = selected.map((tool) =>
    indexRows.find((r) => r.tool === tool),
  );
  const scores = entries
    .map((r) =>
      t(
        `${displayName(r.tool)} ranked #${r.rank} of ${rows.length} with ${indexScore(r.score)} HTI points across ${r.coverage} of 3 dimensions${staleNote(r.stale)}.`,
        `${displayName(r.tool)} 在 ${rows.length} 个工具中排名第 ${r.rank}，HTI 得分 ${indexScore(r.score)}，覆盖 ${r.coverage}/3 个维度${staleNote(r.stale)}。`,
      ),
    )
    .join(t(" ", ""));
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
    const dates = [
      ...new Set(
        selected.map((tool) => (key === "npm" ? data.end : tool[key].asof)),
      ),
    ].sort();
    const label = observationLabel(key, dates.join(", "), days);
    const note = staleNote(selected.some((tool) => tool[key].error));
    return t(
      `${names} led the selection with ${num(top)} ${label}${note}.`,
      `${label}中，${names} 以 ${num(top)} 位居所选工具首位${note}。`,
    );
  });
  const lead = report.length
    ? report.join(t(" ", ""))
    : t(
        "These tools have no tracked channel in common.",
        "所选工具没有共同跟踪的渠道。",
      );
  if (selected.length === 1)
    return `<p class="findings">${data.date} · ${scores}</p>`;
  const names = new Intl.ListFormat(zh ? "zh-CN" : "en").format(
    selected.map(displayName),
  );
  return (
    answer(
      t(`How do ${names} compare on HTI?`, `${names} 的 HTI 表现如何？`),
      data.date + " · " + scores,
    ) +
    answer(
      t("Which tools lead on shared channels?", "共同渠道中哪些工具领先？"),
      lead,
    )
  );
}

function pairLinks(tool) {
  const pairs = tool
    ? featuredPairs.filter((pair) => pair.includes(tool.slug))
    : featuredPairs;
  if (!pairs.length) return "";
  return `<section><h2>${t("Featured comparisons", "精选对比")}</h2><div class="pair-links">${pairs
    .map(
      (pair) =>
        `<a href="${withDays(url(pairPath(pair)))}">${pair.map((slug) => displayName(findTool(slug))).join(" vs ")}</a>`,
    )
    .join("")}</div></section>`;
}

function rankingSummary() {
  const ranked =
    metric === "momentum"
      ? momentum(indexRows)
      : metric === "overall"
        ? indexRows
        : metric === "npm"
          ? rankings(rows, days)
          : channelRankings(rows, metric);
  if (!ranked.length)
    return t(
      `No tools have comparable HTI scores for the seven days ending ${data.date}.`,
      `截至 ${data.date}，暂无可比较 7 天 HTI 变化的工具。`,
    );
  const top = ranked.filter((r) => r.rank === 1);
  const leaders = top.map((r) => displayName(r.tool)).join(", ");
  const note = staleNote(ranked.some((r) => r.stale));
  if (metric === "overall")
    return t(
      `On ${data.date}, ${leaders} ranked first among ${ranked.length} coding agents with ${indexScore(top[0].score)} Harness Trends Index points${note}.`,
      `${data.date}，${leaders} 以 ${indexScore(top[0].score)} 分位列 ${ranked.length} 个 AI 编程工具的 HTI 综合榜首${note}。`,
    );
  if (metric === "momentum")
    return t(
      `Among ${ranked.length} comparable tools, ${leaders} led the seven-day HTI change at ${indexScore(top[0].score)} points through ${data.date}.`,
      `截至 ${data.date}，${leaders} 的 7 天 HTI 变化为 ${indexScore(top[0].score)} 分，在 ${ranked.length} 个可比工具中排名第一。`,
    );
  const label = observationLabel(
    metric,
    metric === "npm" ? data.end : top[0].asof,
    days,
  );
  return t(
    `${leaders} ranked first among ${ranked.length} tools with ${num(top[0].count)} ${label}${note}.`,
    `${label}中，${leaders} 以 ${num(top[0].count)} 位列 ${ranked.length} 个工具之首${note}。`,
  );
}
