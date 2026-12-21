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
    })
    .sort((a, b) => b.count - a.count);
  const total = items.reduce((n, x) => n + x.count, 0);
  const prior = items.reduce((n, x) => n + x.previous, 0);
  return items.map((x, i) => {
    const share = total ? (100 * x.count) / total : null;
    return {
      ...x,
      rank: i + 1,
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
function rankByScore(items) {
  items.sort((a, b) => b.score - a.score);
  items.forEach((item, i) => {
    const previous = items[i - 1];
    item.rank = previous?.score === item.score ? previous.rank : i + 1;
  });
  return items;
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
  return rankByScore(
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
      const score =
        (6 * (distribution ?? 50) +
          2 * (community ?? 50) +
          2 * (ecosystem ?? 50)) /
        10;
      return {
        tool,
        channels,
        distribution,
        community,
        ecosystem,
        coverage,
        score: Number(score.toFixed(6)),
        stale: Object.values(tool).some((v) => v?.error),
      };
    }),
  );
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
    return {
      ...entry,
      week: prior ? prior.rank - entry.rank : null,
      month: older ? older.rank - entry.rank : null,
      gain: prior ? Number((entry.score - prior.score).toFixed(6)) : null,
    };
  });
}

function momentum(index) {
  return rankByScore(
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
    rollingShares,
    windowTotal,
    harnessIndex,
    indexChanges,
    momentum,
  };
