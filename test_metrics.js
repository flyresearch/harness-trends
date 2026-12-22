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

const { harnessIndex, indexChanges, momentum } = require("./site/metrics");
test("HTI uses a fixed 30-day window and the best distribution percentile", () => {
  const index = harnessIndex([
    { ...pkg("A", 1000, 1), brew: { value: 50 }, gh: { value: 100 } },
    { ...pkg("B", 0, 10), brew: { value: 1 }, gh: { value: 1 } },
    { name: "C", brew: { value: 20, error: "timeout" } },
  ]);
  assert.deepEqual(
    index.map((r) => [r.tool.name, r.score, r.coverage]),
    [
      ["A", 90, 2],
      ["B", 70, 2],
      ["C", 50, 1],
    ],
  );
  assert.equal(index[0].channels.npm.score, 0);
  assert.equal(index[2].community, null);
  assert.equal(index[2].stale, true);
});

test("HTI uses midranks, neutral singletons and shared overall ranks", () => {
  const index = harnessIndex([
    { name: "A", py: { value: 10 }, gh: { value: 5 } },
    { name: "B", py: { value: 10 } },
    { name: "C", py: { value: 0 } },
  ]);
  assert.deepEqual(
    index.map((r) => [r.rank, r.score]),
    [
      [1, 65],
      [1, 65],
      [3, 20],
    ],
  );
  assert.equal(index[0].community, 50);
  assert.equal(index[0].distribution, 75);
});

test("HTI changes require exact UTC dates and compare the same tool", () => {
  const index = harnessIndex([
    { name: "A", brew: { value: 8 } },
    { name: "B", brew: { value: 4 } },
  ]);
  const changes = indexChanges(
    index,
    {
      "2026-12-25": { A: { rank: 3, score: 78 } },
      "2026-12-24": { B: { rank: 2, score: 10 } },
      "2026-12-02": { B: { rank: 1, score: 33 } },
    },
    "2027-01-01",
  );
  assert.deepEqual(
    changes.map((r) => [r.week, r.month, r.gain]),
    [
      [2, null, 2],
      [null, -1, null],
    ],
  );
  assert.deepEqual(
    momentum(changes).map((r) => [r.tool.name, r.score]),
    [["A", 2]],
  );
});

test("display ranks agree across tied channel counts and HTI sources", () => {
  const { channelRankings } = require("./site/metrics");
  const tools = [10, 10, 5].map((value, i) => ({
    ...pkg(String(i), 1, value),
    brew: { value },
    gh: { value },
    vs: { value },
    py: { value },
  }));
  const index = harnessIndex(tools);
  for (const key of ["npm", "brew", "gh", "vs", "py"]) {
    const rows =
      key === "npm" ? rankings(tools, 30) : channelRankings(tools, key);
    assert.deepEqual(
      rows.map((r) => r.rank),
      [1, 1, 3],
    );
    assert.deepEqual(
      index.map((r) => r.channels[key].rank),
      [1, 1, 3],
    );
    assert.equal(index[0].channels[key].score, 75);
  }
});

test("stale endpoints and changed channels suppress only affected comparisons", () => {
  const index = harnessIndex([
    { name: "A", brew: { value: 90 } },
    { name: "B", brew: { value: 80, error: "timeout" } },
    { name: "C", brew: { value: 70 } },
    { name: "D", brew: { value: 60 } },
  ]);
  const old = {
    rank: 4,
    score: 20,
    coverage: 1,
    channelSet: "brew",
    stale: false,
  };
  const changes = indexChanges(
    index,
    {
      "2026-12-14": {
        A: { ...old, stale: true },
        B: old,
        C: { ...old, channelSet: "py" },
        D: old,
      },
      "2026-11-21": {
        A: old,
        B: old,
        C: { ...old, coverage: 2 },
        D: { ...old, stale: true },
      },
    },
    "2026-12-21",
  );
  assert.deepEqual(
    changes.map((r) => [r.week, r.weekIssue, r.month, r.monthIssue]),
    [
      [null, "stale", 3, null],
      [null, "stale", null, "stale"],
      [null, "coverage", null, "coverage"],
      [0, null, null, "stale"],
    ],
  );
  assert.deepEqual(
    momentum(changes).map((r) => r.tool.name),
    ["D"],
  );
});

test("tool pages show current scores when the history script fails", async () => {
  const vm = require("node:vm");
  const { readFileSync } = require("node:fs");
  const main = { innerHTML: "", cloneNode: () => ({}) };
  const context = vm.createContext({
    document: {
      documentElement: {},
      querySelector: (selector) => {
        if (selector === "main") return main;
        if (selector === "#chart" || selector === 'link[rel="canonical"]')
          return null;
        return {};
      },
    },
    location: { pathname: "/", hash: "", search: "?tool=agy" },
    localStorage: {},
    window: {},
    updateMetadata: () => {},
    AbortSignal,
    URLSearchParams,
    URL: { createObjectURL: () => "blob:test" },
    Blob,
    fetch: async () => ({
      ok: true,
      json: async () => require("./site/data.json"),
    }),
    console,
  });
  for (const file of ["metrics", "brief", "routes", "content", "app"]) {
    await vm.runInContext(
      readFileSync("site/" + file + ".js", "utf8"),
      context,
    );
  }
  assert.match(main.innerHTML, /HTI history is unavailable/);
  assert.match(main.innerHTML, /Harness Trends Index/);
  assert.match(main.innerHTML, /Antigravity CLI/);
  assert.match(main.innerHTML, /Homebrew installs/);
});

test("sensitivity recomputes the entire catalog, preserving ties and official scores", () => {
  const { sensitivity } = require("./site/metrics");
  const tools = [
    { name: "A", brew: { value: 50 }, gh: { value: 100 }, vs: { value: 20 } },
    { name: "B", brew: { value: 80 } },
    { name: "C", brew: { value: 80 } },
  ];
  const index = sensitivity(harnessIndex(tools));
  const full = index.find((r) => r.tool.name === "A");
  assert.equal(full.zero.score, full.hundred.score);
  const tied = index.filter((r) => r.coverage === 1);
  assert.deepEqual(tied[0].hundred, tied[1].hundred);
  assert.equal(tied[0].score, 65);
  assert.equal(tied[0].zero.score, 45);
  assert.equal(tied[0].hundred.score, 85);
  const mixed = sensitivity(
    harnessIndex([
      { name: "A", brew: { value: 90 }, gh: { value: 1 }, vs: { value: 1 } },
      { name: "B", brew: { value: 80 } },
      { name: "C", brew: { value: 70 }, gh: { value: 2 }, vs: { value: 2 } },
    ]),
  );
  assert.deepEqual(
    [mixed[0].rank, mixed[0].zero.rank, mixed[0].hundred.rank],
    [1, 1, 2],
  );
});

test("a package replacement on the same channel breaks rank comparisons", () => {
  const entry = (id) =>
    harnessIndex([{ name: "Agent", gh: { id, value: 99 } }])[0];
  const history = { "2026-12-14": { Agent: entry("old") } };
  const [row] = indexChanges([entry("new")], history, "2026-12-21");
  assert.equal(row.weekIssue, "coverage");
  assert.equal(row.week, null);
  assert.equal(row.gain, null);
});

const { historicalRankings, timelineDates } = require("./site/timeline");

test("history selects the preceding published snapshot and validates shared dates", () => {
  const dates = ["2026-12-21", "2026-12-17", "2026-07-01"];
  const pick = (query) => timelineDates(dates, new URLSearchParams(query));
  assert.deepEqual(pick(""), { to: dates[0], from: dates[1] });
  assert.deepEqual(pick("to=2026-12-17"), { to: dates[1], from: dates[2] });
  assert.deepEqual(pick("from=&to=2026-12-17"), { to: dates[1], from: "" });
  assert.deepEqual(pick("to=2026-07-01"), { to: dates[2], from: "" });
  for (const query of [
    "from=2026-12-21",
    "to=bad",
    "from=2026-12-20",
    "to=2026-07-01&from=2026-12-17",
  ])
    assert.equal(pick(query).invalid, true);
});

test("channel contributions reconcile when the best distribution channel switches", () => {
  function snapshot(a, b) {
    const row = (npm, brew, gh, vs) => ({
      npm: { value: Array(30).fill(npm) },
      brew: { value: brew },
      gh: { value: gh },
      vs: { value: vs },
    });
    return { products: { A: row(a, b, b, a), B: row(b, a, a, b) } };
  }
  const { entries } = historicalRankings(snapshot(1, 2), snapshot(2, 1));
  assert.deepEqual(entries[0].contributions, {
    npm: -30,
    brew: 30,
    gh: 20,
    vs: -20,
  });
  assert.equal(entries[0].gain, 0);
  assert.equal(entries[0].movement, 0);
  const sample = (order) => ({
    products: Object.fromEntries(
      order.map((value, i) => [
        "Tool" + i,
        {
          npm: { value: Array(30).fill(value) },
          brew: { value: i },
          py: { value: 8 - value },
          gh: { value },
          vs: { value: i },
        },
      ]),
    ),
  });
  const before = sample([3, 4, 1, 2, 5, 6, 7]);
  const after = sample([7, 1, 3, 4, 2, 6, 5]);
  for (const row of historicalRankings(after, before).entries) {
    const sum = Object.values(row.contributions).reduce((a, b) => a + b, 0);
    assert(Math.abs(sum - row.gain) < 0.0000011);
    assert.equal(row.movement, row.noLongerAhead.length - row.nowAhead.length);
  }
});

test("historical rank explanations respect ties, exits, stale sources and coverage", () => {
  const tool = (value) => ({ gh: { id: "gh", value } });
  const prior = {
    products: { A: tool(4), B: tool(5), C: tool(9), D: tool(2), E: tool(3) },
  };
  const current = {
    products: { A: tool(6), B: tool(6), D: tool(3), E: tool(4), F: tool(7) },
  };
  current.products.D.gh.error = "timeout";
  current.products.E.gh.id = "changed";
  const { entries, removed } = historicalRankings(current, prior);
  const byName = Object.fromEntries(
    entries.map((entry) => [entry.tool.name, entry]),
  );
  assert.deepEqual(removed, ["C"]);
  assert.equal(byName.A.movement, 1);
  assert.deepEqual(byName.A.noLongerAhead, ["C", "B"]);
  assert.deepEqual(byName.A.nowAhead, ["F"]);
  assert.equal(byName.D.issue, "stale");
  assert.equal(byName.E.issue, "coverage");
  assert.equal(byName.F.issue, "new");
  for (const row of [byName.D, byName.E, byName.F]) {
    assert.equal(row.contributions, undefined);
    assert.equal(row.movement, undefined);
  }
});
