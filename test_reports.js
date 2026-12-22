"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildReports, period, previews } = require("./reports");
const { comparisonPath, readRoute } = require("./site/routes");

test("ISO weeks and calendar months honor UTC boundaries and leap years", () => {
  assert.equal(period("2027-01-03", "weekly").id, "2026-W53");
  assert.equal(period("2027-01-10", "weekly").id, "2027-W01");
  const snapshot = {
    date: "2024-03-02",
    end: "2024-03-01",
    products: { A: { npm: { value: [...Array(364).fill(1), 1000] } } },
  };
  const [week, month] = previews(snapshot);
  assert.equal(week.end, "2024-02-25");
  assert.equal(month.end, "2024-02-29");
  assert.deepEqual(month.npm, [{ name: "A", current: 29, previous: 31 }]);
  assert.equal(period("2027-01-31", "monthly").previousStart, "2026-12-01");
});

function snapshot(date, end, values) {
  const products = {};
  for (const [name, value] of Object.entries(values)) {
    products[name] = {
      gh: { id: name, value, asof: date },
      brew: { id: name, value, asof: date },
      npm: { id: name, value: Array(365).fill(value), asof: date },
    };
  }
  return { date, end, products };
}

function reports(...snapshots) {
  const dates = new Map(snapshots.map((day) => [day.date, day]));
  return buildReports(snapshots[0], [...dates.keys()], (day) => dates.get(day));
}

test("editions require both exact boundaries, a comparable sample and complete npm data", () => {
  const first = snapshot("2026-12-27", "2026-12-26", { A: 1 });
  const last = snapshot("2027-01-03", "2027-01-02", { A: 2 });
  const source = snapshot("2027-01-05", "2027-01-03", { A: 3 });
  assert.equal(reports(source, last).size, 1);
  assert.equal(reports(last, first).size, 1);
  const edition = reports(source, last, first).get("/reports/weekly/2026-W53/");
  assert.equal(edition.npm[0].current, 21);
  assert.equal(edition.source, source.date);
  last.products.A.gh.error = "timeout";
  assert.equal(reports(source, last, first).size, 1);
});

test("monthly reports keep catalog changes separate from rank and channel deltas", () => {
  const first = snapshot("2026-11-30", "2026-11-29", {
    A: 10,
    B: 20,
    C: 3,
    D: 4,
    E: 1,
  });
  const last = snapshot("2026-12-31", "2026-12-30", {
    A: 30,
    B: 5,
    C: 3,
    D: 4,
    F: 1,
  });
  const source = snapshot("2027-01-02", "2027-01-01", {
    A: 30,
    B: 5,
    C: 3,
    D: 4,
    F: 1000,
  });
  const later = snapshot("2027-01-04", "2027-01-03", { A: 1000 });
  last.products.C.gh.id = "replacement";
  last.products.D.brew.error = "timeout";
  const report = reports(later, source, last, first).get(
    "/reports/monthly/2026-12/",
  );
  assert.deepEqual(report.added, ["F"]);
  assert.deepEqual(report.removed, ["E"]);
  assert.deepEqual(report.changed, ["C"]);
  assert.deepEqual(report.movements, [
    { name: "A", change: 1 },
    { name: "B", change: -1 },
  ]);
  assert.deepEqual(
    report.counters.find((r) => r.name === "B"),
    { name: "B", gh: -15, brew: -15 },
  );
  assert.equal(report.counters.find((r) => r.name === "D").brew, undefined);
  assert.equal(report.counters.find((r) => r.name === "C").gh, undefined);
  assert.deepEqual(report.npm[0], {
    name: "F",
    current: 31000,
    previous: null,
  });
  assert.deepEqual(report.npm[1], { name: "A", current: 930, previous: 900 });
  const preview = reports(later, source, last, first).get("/reports/")
    .previews[1];
  assert.deepEqual(preview.npm, report.npm);
  assert.equal(preview.source, source.date);
  assert.equal(preview.sourceEnd, source.end);
  assert.equal(report.source, source.date);
});

test("curated three-way selections resolve in any order while retaining time range", () => {
  const path = comparisonPath(["gemini-cli", "codex", "claude-code"]);
  assert.equal(path, "/compare/claude-code-vs-codex-vs-gemini-cli/");
  const { query } = readRoute(
    "/zh" + path + "index.html",
    "?compare=agy&days=7",
  );
  assert.equal(query.get("compare"), "claude-code,codex,gemini-cli");
  assert.equal(query.get("days"), "7");
});

test("reports skip missing daily coverage and separate new sources from missing days", () => {
  const first = snapshot("2026-12-27", "2026-12-26", { A: 1, B: 2 });
  const last = snapshot("2027-01-03", "2027-01-02", { A: 1, B: 2 });
  first.products.B.npm.id = "old";
  const late = snapshot("2027-12-31", "2027-12-30", { A: 10, B: 20 });
  assert.equal(reports(late, last, first).size, 1);
  const source = snapshot("2027-01-05", "2027-01-04", { A: 10, B: 20 });
  source.products.A.npm.value = Array(14).fill(10);
  assert.equal(reports(source, last, first).size, 1);
  source.products.A.npm.value.push(10);
  const all = reports(source, last, first);
  const edition = all.get("/reports/weekly/2026-W53/");
  assert.deepEqual(edition.npm[0], { name: "B", current: 140, previous: null });
  assert.deepEqual(all.get("/reports/").previews[0].npm, edition.npm);
  assert.equal(edition.baselineEnd, first.end);
  assert.equal(edition.closingEnd, last.end);
});
