"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { publicPaths, readRoute } = require("./site/routes");
const { buildHistory } = require("./history");
const { publish, pageRevision, checkLinks } = require("./publication");

test("directory aliases respect canonical views and legacy root selections", () => {
  const paths = publicPaths(
    ["aider"],
    ["2026-12-01", "2026-12-02", "2026-11-30"],
  );
  assert.equal(
    paths.filter((p) => p.startsWith("/dataset/archive/")).length,
    3,
  );
  for (const route of paths)
    for (const prefix of ["", "/zh"]) {
      const result = readRoute(
        prefix + route + "index.html",
        "?tool=agy&compare=agy&days=7",
      );
      assert.equal(result.path, route);
      assert.equal(result.query.get("days"), "7");
      assert.equal(
        result.query.get("tool"),
        route === "/" ? "agy" : route === "/tools/aider/" ? "aider" : null,
      );
    }
});

test("archive batches blobs by byte length and retains the newest snapshot per UTC date", () => {
  const snapshot = (date, value) =>
    Buffer.from(
      JSON.stringify({ date, products: { 工具: { gh: { value } } } }),
    );
  const current = snapshot("2026-12-21", 5);
  const old = [
    snapshot("2026-12-21", 4),
    snapshot("2026-12-19", 3),
    ...Array(31).fill(snapshot("2026-12-19", 2)),
    snapshot("2026-01-01", 1),
  ];
  let batches = 0;
  function git(cmd, args, options) {
    if (args[0] === "log") return old.map((_, i) => i).join("\n");
    assert.deepEqual(args, ["cat-file", "--batch"]);
    batches++;
    return Buffer.concat(
      options.input
        .trim()
        .split("\n")
        .map((line) => {
          const blob = old[line.split(":")[0]];
          return Buffer.concat([
            Buffer.from("id blob " + blob.length + "\n"),
            blob,
            Buffer.from("\n"),
          ]);
        }),
    );
  }
  const files = {};
  const { history, dates } = buildHistory(
    current,
    (name, raw) => (files[name] = JSON.parse(raw)),
    git,
  );
  assert.equal(batches, 2);
  assert.deepEqual(dates, ["2026-12-21", "2026-12-19", "2026-01-01"]);
  assert.deepEqual(Object.keys(history), ["2026-12-19"]);
  assert.deepEqual(
    dates.map(
      (day) => files["dataset/" + day + ".json"].products["工具"].gh.value,
    ),
    [5, 3, 1],
  );
  assert.throws(
    () => buildHistory(snapshot("2026-02-30", 0), () => {}, git),
    /Invalid UTC/,
  );
});

test("only changed content advances lastmod", () => {
  const previous = pageRevision("intro", null, "2026-01-01");
  assert.deepEqual(pageRevision("intro", previous, "2026-02-01"), previous);
  assert.equal(
    pageRevision("revised", previous, "2026-02-01").lastmod,
    "2026-02-01",
  );
});

test("a disconnected bilingual cycle fails reachability", () => {
  const graph = new Map([
    ["/", []],
    ["/a/", ["/zh/a/"]],
    ["/zh/a/", ["/a/"]],
  ]);
  assert.throws(() => checkLinks(graph, "."), /Orphan/);
  graph.get("/").push("/a/");
  checkLinks(graph, ".");
  graph.get("/a/").push("/missing.json");
  assert.throws(() => checkLinks(graph, "."), /Missing download/);
});

test("failed builds preserve output and successful builds remove stale files", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "publication-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const destination = path.join(root, "dist");
  const write = (dir) => fs.writeFileSync(path.join(dir, "index.html"), "ok");
  await publish(destination, write);
  fs.writeFileSync(path.join(destination, "stale"), "");
  await assert.rejects(
    publish(destination, (dir) => {
      write(dir);
      throw new Error("failed");
    }),
    /failed/,
  );
  assert.equal(
    fs.readFileSync(path.join(destination, "index.html"), "utf8"),
    "ok",
  );
  assert(fs.existsSync(path.join(destination, "stale")));
  await publish(destination, write);
  assert.deepEqual(fs.readdirSync(destination), ["index.html"]);
  assert.deepEqual(fs.readdirSync(root), ["dist"]);
});

test("catalog fingerprints ignore counts and ordering but distinguish package changes", () => {
  const { snapshotVersion } = require("./history");
  const catalog = (products) =>
    snapshotVersion({ products }, JSON.stringify(products)).catalog;
  const x = { gh: { id: "x", value: 12 } };
  const y = { brew: { id: "y", value: 1 } };
  assert.equal(
    catalog({ x, y }),
    catalog({ y, x: { gh: { id: "x", value: 321 } } }),
  );
  assert.notEqual(
    catalog({ x, y }),
    catalog({ x, y: { brew: { id: "z", value: 1 } } }),
  );
});

test("quality flags gaps, stale observations, cumulative declines and extreme changes", () => {
  const { qualityReport } = require("./quality");
  const previous = {
    date: "2026-12-20",
    products: {
      A: {
        gh: { id: "a", asof: "2026-12-20", value: 101 },
        brew: { id: "b", asof: "2026-12-20", value: 1000 },
      },
    },
  };
  const current = {
    date: "2026-12-21",
    end: "2026-12-20",
    products: {
      A: {
        gh: { id: "a", asof: "2026-12-21", value: 100 },
        brew: { id: "b", asof: "2026-12-21", value: 100 },
        vs: { error: "timeout", asof: "2026-12-18", value: 30 },
        npm: { value: [100, 120, 120, 120, 120, 120, 120, 600] },
      },
    },
  };
  const report = qualityReport(current, previous, [
    current.date,
    previous.date,
    "2026-12-18",
  ]);
  assert.deepEqual(report.missing, ["2026-12-19"]);
  assert.deepEqual(
    report.issues.map((i) => i.reason),
    ["decrease", "drop", "stale", "spike"],
  );
  assert.equal(report.issues[2].age, 3);
  assert.deepEqual(qualityReport(current, null, [current.date]).missing, []);
});

test("history validation rejects missing, damaged, misassigned and incomplete series", async () => {
  const { verifySeries } = require("./publication");
  const bytes = Buffer.from(JSON.stringify([["2026-12-20", 1, 80, false]]));
  const hash = require("node:crypto")
    .createHash("sha256")
    .update(bytes)
    .digest("hex")
    .slice(0, 16);
  const series = { a: "/assets/a." + hash + ".json" };
  const row = { rank: 1, score: 80, stale: false };
  const history = { "2026-12-20": { A: row }, "2026-12-14": { A: row } };
  const verify = (read, map = series) =>
    verifySeries(read, map, history, [{ name: "A", slug: "a" }], "2026-12-21");
  await verify(() => bytes);
  await assert.rejects(
    verify(() => {
      throw Error("missing");
    }),
    /missing/,
  );
  await assert.rejects(verify(() => Buffer.from("[]")));
  await assert.rejects(
    verify(() => bytes, { a: series.a.replace("/a.", "/b.") }),
  );
  await assert.rejects(verify(() => bytes, {}));
  row.rank = 2;
  await assert.rejects(verify(() => bytes));
});

test("asset retention rotates distinct releases and verifies cached content", async (t) => {
  const { retainAssets } = require("./publication");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "retention-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, "dist");
  const name = (value) =>
    "/assets/app." +
    require("node:crypto")
      .createHash("sha256")
      .update(value)
      .digest("hex")
      .slice(0, 16) +
    ".js";
  const build = (value) =>
    publish(dist, async (output) => {
      fs.mkdirSync(path.join(output, "assets"));
      fs.writeFileSync(path.join(output, name(value)), value);
      retainAssets(output, dist, new Set([name(value)]), {});
    });
  for (const value of ["a", "b", "b", "c"]) await build(value);
  const asset = (value) => path.join(dist, name(value));
  assert(fs.existsSync(asset("a")));
  await build("d");
  assert(!fs.existsSync(asset("a")));
  for (const value of ["b", "c", "d"])
    assert.equal(fs.readFileSync(asset(value), "utf8"), value);
  fs.writeFileSync(asset("d"), "damaged");
  await assert.rejects(build("e"));
  assert(!fs.existsSync(asset("e")));
});
