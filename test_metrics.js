const { test } = require("node:test");
const assert = require("node:assert/strict");
const { rankings, rollingShares, windowTotal } = require("./site/metrics");
const pkg = (name, prev, current) => ({
  name,
  npm: {
    value: [
      ...Array(305).fill(1),
      ...Array(30).fill(prev),
      ...Array(30).fill(current),
    ],
  },
});
test("ranking uses a common denominator and consecutive complete periods", () => {
  const rows = [pkg("A", 4, 1), pkg("B", 1, 9), { name: "C" }];
  const [b, a] = rankings(rows, 30);
  assert.deepEqual(
    [
      b.tool.name,
      b.count,
      b.rank,
      b.oldRank,
      b.share,
      b.points,
      b.growth,
      b.week,
    ],
    ["B", 270, 1, 2, 90, 70, 800, 0],
  );
  assert.equal(a.points, -70);
  assert.equal(a.growth, -75);
  assert.equal(windowTotal([1, 2, 3, 4, 5], 2, 1), 7);
});
test("missing baselines do not imply zero growth", () => {
  const row = pkg("new", 0, 1);
  assert.equal(rankings([row], 30)[0].growth, null);
  assert.equal(rankings([row], 365)[0].points, null);
  assert.equal(rankings([row], 365)[0].growth, null);
  assert.equal(rankings([row], 365)[0].week, 0);
});
test("rolling chart keeps the four leaders and pools the rest", () => {
  const series = rollingShares(
    rankings(
      [6, 5, 4, 3, 2, 1].map((n) => pkg(String(n), 1, n)),
      30,
    ),
  );
  assert.equal(series.length, 90);
  assert.deepEqual(
    series.at(-1),
    [6, 5, 4, 3, 3].map((n) => n / 21),
  );
  assert.deepEqual(
    series[0],
    [1, 1, 1, 1, 2].map((n) => n / 6),
  );
  assert.equal(series.at(-30)[0], 12 / (36 + 21));
});

test("agy is discoverable without changing the npm denominator", () => {
  const { matchesTool, toolSlug, channelRankings } = require("./site/brief");
  const agy = {
    name: "Antigravity CLI",
    slug: toolSlug("Antigravity CLI"),
    brew: { id: "cask/antigravity-cli", value: 20, asof: "2026-12-01" },
  };
  const tools = [
    agy,
    pkg("A", 1, 1),
    { ...pkg("B", 2, 3), brew: { value: 30, asof: "2026-12-02" } },
  ];
  assert(matchesTool(agy, "agy"));
  assert(matchesTool(agy, "antigravity"));
  assert(matchesTool(agy, "cask/antigravity-cli"));
  assert.equal(channelRankings(tools, "brew")[1].tool, agy);
  assert.equal(channelRankings(tools, "brew")[1].rank, 2);
  assert.deepEqual(
    rankings(tools, 30).map((x) => x.share),
    [75, 25],
  );
});
