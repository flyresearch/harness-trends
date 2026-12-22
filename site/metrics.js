"use strict";
// All windows end on the last complete npm day, including the chart's final point.
function windowTotal(series, size, offset = 0) {
  const end = series.length - offset;
  if (end < size) return null;
  return series.slice(end - size, end).reduce((a, b) => a + b, 0);
}
function rankings(products, size) {
  const items = products
    .filter((r) => r.npm)
    .map((tool) => {
      const values = tool.npm.value;
      const count = windowTotal(values, size),
        previous = windowTotal(values, size, size);
      function growth(n) {
        const before = windowTotal(values, n, n);
        return before ? (windowTotal(values, n) / before - 1) * 100 : null;
      }
      return { tool, count, previous, growth: growth(size), week: growth(7) };
    });
  const total = items.reduce((n, x) => n + x.count, 0);
  const prior = items.reduce((n, x) => n + x.previous, 0);
  return rankBy(items, "count").map((x) => {
    const share = total ? (100 * x.count) / total : null;
    return {
      ...x,
      share,
      points:
        prior && share !== null ? share - (100 * x.previous) / prior : null,
      oldRank: prior
        ? 1 + items.filter((y) => y.previous > x.previous).length
        : null,
    };
  });
}
function rollingShares(ranked) {
  return Array.from({ length: 90 }, (_, i) => {
    const counts = ranked.map((r) => windowTotal(r.tool.npm.value, 7, 89 - i));
    const total = counts.reduce((a, b) => a + b, 0);
    if (!total) return null;
    return [
      ...counts.slice(0, 4),
      counts.slice(4).reduce((a, b) => a + b, 0),
    ].map((v) => v / total);
  });
}
// Competition ranks for display, midranks for the channel percentiles.
function rankBy(items, key = "score") {
  items.sort((a, b) => b[key] - a[key]);
  items.forEach((item, i) => {
    const previous = items[i - 1];
    item.rank = previous && previous[key] === item[key] ? previous.rank : i + 1;
  });
  return items;
}

function channelRankings(tools, channel) {
  return rankBy(
    tools
      .filter((r) => r[channel])
      .map((tool) => ({
        tool,
        count: tool[channel].value,
        asof: tool[channel].asof,
        stale: !!tool[channel].error,
      })),
    "count",
  );
}

// Append a release when the scoring rules change.
const htiReleases = [{ from: "2026-12-21", version: 1 }];
const htiVersion = htiReleases.at(-1).version;
function weightedScore({ distribution, community, ecosystem }, missing) {
  const points =
    (6 * (distribution ?? missing) +
      2 * (community ?? missing) +
      2 * (ecosystem ?? missing)) /
    10;
  return Number(points.toFixed(6));
}

// Apply the same assumption to the entire catalog before ranking each scenario.
function sensitivity(index) {
  for (const [name, missing] of [
    ["zero", 0],
    ["hundred", 100],
  ]) {
    const scenario = index.map((entry) => ({
      entry,
      score: weightedScore(entry, missing),
    }));
    for (const { entry, score, rank } of rankBy(scenario))
      entry[name] = { score, rank };
  }
  return index;
}

function harnessIndex(tools) {
  const entries = tools.map((tool) => ({ tool, channels: {} }));
  for (const key of ["npm", "brew", "py", "gh", "vs"]) {
    const values = entries
      .filter(({ tool }) => tool[key])
      .map((entry) => {
        const source = entry.tool[key];
        const value =
          key === "npm" ? windowTotal(source.value, 30) : source.value;
        return { entry, value };
      })
      .sort((a, b) => b.value - a.value);
    for (let start = 0; start < values.length;) {
      let end = start + 1;
      while (end < values.length && values[end].value === values[start].value)
        end++;
      const midrank = (start + end + 1) / 2;
      const score =
        values.length === 1
          ? 50
          : (100 * (values.length - midrank)) / (values.length - 1);
      for (let i = start; i < end; i++) {
        values[i].entry.channels[key] = { rank: start + 1, score };
      }
      start = end;
    }
  }
  return rankBy(
    entries.map(({ tool, channels }) => {
      const sources = ["npm", "brew", "py"].filter((key) => channels[key]);
      const distribution = sources.length
        ? Math.max(...sources.map((key) => channels[key].score))
        : null;
      const community = channels.gh?.score ?? null;
      const ecosystem = channels.vs?.score ?? null;
      const coverage = [distribution, community, ecosystem].filter(
        (v) => v !== null,
      ).length;
      const score = weightedScore({ distribution, community, ecosystem }, 50);
      return {
        tool,
        channels,
        channelSet: Object.keys(channels).join("|"),
        sourceIds: Object.keys(channels)
          .map((key) => tool[key].id)
          .join("|"),
        distribution,
        community,
        ecosystem,
        coverage,
        score,
        stale: Object.values(tool).some((v) => v?.error),
      };
    }),
  );
}

function comparisonIssue(current, previous) {
  if (!previous) return null;
  if (current.stale || previous.stale) return "stale";
  // Older snapshots may contain only rank and score.
  if (
    (previous.channelSet != null &&
      previous.channelSet !== current.channelSet) ||
    (previous.sourceIds != null && previous.sourceIds !== current.sourceIds) ||
    (previous.coverage != null && previous.coverage !== current.coverage)
  )
    return "coverage";
  return null;
}

function indexChanges(index, history, today) {
  const previous = (days) =>
    history[
      new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10)
    ];
  const week = previous(7),
    month = previous(30);
  return index.map((entry) => {
    const name = entry.tool.name;
    const prior = week?.[name];
    const older = month?.[name];
    const weekIssue = comparisonIssue(entry, prior);
    const monthIssue = comparisonIssue(entry, older);
    return {
      ...entry,
      weekIssue,
      monthIssue,
      week: prior && !weekIssue ? prior.rank - entry.rank : null,
      month: older && !monthIssue ? older.rank - entry.rank : null,
      gain:
        prior && !weekIssue
          ? Number((entry.score - prior.score).toFixed(6))
          : null,
    };
  });
}

function momentum(index) {
  return rankBy(
    index
      .filter((r) => r.gain !== null)
      .map((r) => ({
        tool: r.tool,
        score: r.gain,
        current: r.score,
        overall: r.rank,
        week: r.week,
        stale: r.stale,
      })),
  );
}

if (typeof module !== "undefined")
  module.exports = {
    rankings,
    channelRankings,
    rollingShares,
    windowTotal,
    harnessIndex,
    sensitivity,
    htiVersion,
    htiReleases,
    comparisonIssue,
    indexChanges,
    momentum,
  };
