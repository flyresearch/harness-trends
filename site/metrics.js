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
if (typeof module !== "undefined")
  module.exports = { rankings, rollingShares, windowTotal };
