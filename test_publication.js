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
