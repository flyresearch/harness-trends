"use strict";
const {
  harnessIndex,
  comparisonIssue,
  windowTotal,
} = require("./site/metrics");

const dayMs = 86400000;
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const offset = (date, days) => iso(Date.parse(date) + days * dayMs);

// A Sunday belongs to the ISO year of its Thursday.
function period(end, kind) {
  const date = new Date(end);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  if (kind === "monthly") {
    const start = iso(Date.UTC(year, month, 1));
    return {
      kind,
      id: end.slice(0, 7),
      start,
      end,
      previousStart: iso(Date.UTC(year, month - 1, 1)),
      baseline: offset(start, -1),
    };
  }
  const thursday = new Date(offset(end, -3));
  const weekYear = thursday.getUTCFullYear();
  const week =
    1 + Math.floor((thursday - Date.UTC(weekYear, 0, 1)) / (7 * dayMs));
  return {
    kind,
    id: weekYear + "-W" + String(week).padStart(2, "0"),
    start: offset(end, -6),
    end,
    previousStart: offset(end, -13),
    baseline: offset(end, -7),
  };
}

function npmChanges(snapshot, range, baseline, closing) {
  const length = (Date.parse(range.end) - Date.parse(range.baseline)) / dayMs;
  const previousLength =
    1 + (Date.parse(range.baseline) - Date.parse(range.previousStart)) / dayMs;
  const lag = (Date.parse(snapshot.end) - Date.parse(range.end)) / dayMs;
  const changes = [];
  for (const [name, { npm }] of Object.entries(snapshot.products)) {
    if (!npm || npm.error || lag < 0) continue;
    const matches = (day) => {
      const source = day.products[name]?.npm;
      return source && !source.error && source.id === npm.id;
    };
    if (closing && !matches(closing)) continue;
    if (npm.value.length < lag + length + previousLength) return null;
    const current = windowTotal(npm.value, length, lag);
    const previous =
      baseline && !matches(baseline)
        ? null
        : windowTotal(npm.value, previousLength, lag + length);
    changes.push({ name, current, previous });
  }
  return changes.sort((a, b) => b.current - a.current);
}

function previews(snapshot, reports = new Map()) {
  const date = new Date(snapshot.end);
  const sunday = offset(snapshot.end, -date.getUTCDay());
  const monthEnd =
    new Date(offset(snapshot.end, 1)).getUTCDate() === 1
      ? snapshot.end
      : iso(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 0));
  return [period(sunday, "weekly"), period(monthEnd, "monthly")].map(
    (range) => {
      const report = reports.get(
        "/reports/" + range.kind + "/" + range.id + "/",
      );
      return {
        ...range,
        frozen: Boolean(report),
        npm: report ? report.npm : (npmChanges(snapshot, range) ?? []),
        source: report?.source ?? snapshot.date,
        sourceEnd: report?.sourceEnd ?? snapshot.end,
      };
    },
  );
}

function scores(snapshot) {
  return harnessIndex(
    Object.entries(snapshot.products).map(([name, channels]) => ({
      name,
      ...channels,
    })),
  );
}

function edition(range, baseline, closing, source, npm) {
  const prior = new Map(scores(baseline).map((row) => [row.tool.name, row]));
  const ranked = scores(closing);
  const added = [],
    changed = [],
    movements = [],
    counters = [];
  for (const row of ranked) {
    const { tool, rank } = row;
    const old = prior.get(tool.name);
    if (!old) {
      added.push(tool.name);
      continue;
    }
    if (old.channelSet !== row.channelSet || old.sourceIds !== row.sourceIds)
      changed.push(tool.name);
    if (!comparisonIssue(row, old))
      movements.push({ name: tool.name, change: old.rank - rank });
    const counts = { name: tool.name };
    for (const channel of ["brew", "gh"]) {
      const before = old.tool[channel],
        after = tool[channel];
      if (
        before &&
        after &&
        !before.error &&
        !after.error &&
        before.id === after.id &&
        before.asof === range.baseline &&
        after.asof === range.end
      )
        counts[channel] = after.value - before.value;
    }
    if (counts.brew != null || counts.gh != null) counters.push(counts);
  }
  if (!movements.length) return null;
  const removed = [...prior.keys()].filter(
    (name) => !Object.hasOwn(closing.products, name),
  );
  const top = ranked
    .filter((r) => r.rank <= 10)
    .map(({ tool, rank, score, stale }) => ({
      name: tool.name,
      rank,
      score,
      stale,
    }));

  return {
    ...range,
    top,
    added,
    removed,
    changed,
    movements,
    counters,
    npm,
    baselineEnd: baseline.end,
    closingEnd: closing.end,
    sourceEnd: source.end,
    source: source.date,
    total: ranked.length,
  };
}

function buildReports(data, dates, read) {
  const reports = new Map();
  const available = new Set(dates);
  const editions = [];
  for (const end of dates) {
    const kinds = [];
    if (new Date(end).getUTCDay() === 0) kinds.push("weekly");
    if (new Date(offset(end, 1)).getUTCDate() === 1) kinds.push("monthly");
    for (const kind of kinds) {
      const range = period(end, kind);
      if (!available.has(range.baseline) || data.end < end) continue;
      // Use the earliest published series covering the closing date, even after the chart rolls off.
      const baseline = read(range.baseline);
      const closing = read(end);
      let report;
      for (let day = offset(end, 1); day <= data.date; day = offset(day, 1)) {
        if (!available.has(day)) continue;
        const candidate = read(day);
        if (candidate.end >= end) {
          const npm = npmChanges(candidate, range, baseline, closing);
          if (!npm?.length) continue;
          report = edition(range, baseline, closing, candidate, npm);
          break;
        }
      }
      if (!report) continue;
      const path = "/reports/" + kind + "/" + range.id + "/";
      reports.set(path, report);
      editions.push({ ...range, path });
    }
  }
  reports.set("/reports/", { editions, previews: previews(data, reports) });
  return reports;
}
module.exports = { buildReports, period, previews };
