"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHash } = require("node:crypto");

function checkLinks(graph, output) {
  const visited = new Set(["/"]);
  for (const route of visited) {
    for (const link of graph.get(route)) {
      if (link.endsWith("/")) {
        assert(graph.has(link), "Broken link from " + route + " to " + link);
        visited.add(link);
      } else
        assert(
          fs.existsSync(path.join(output, link)),
          "Missing download " + link,
        );
    }
  }
  for (const route of graph.keys())
    assert(visited.has(route), "Orphan page: " + route);
}

function pageRevision(content, previous, day) {
  const digest = createHash("sha256").update(content).digest("hex");
  return previous?.digest === digest ? previous : { digest, lastmod: day };
}

async function publish(destination, generate) {
  const dir = fs.mkdtempSync(destination + ".build-");
  const staged = path.join(dir, "new");
  const backup = path.join(dir, "old");
  fs.mkdirSync(staged);
  try {
    await generate(staged);
    if (fs.existsSync(destination)) fs.renameSync(destination, backup);
    try {
      fs.renameSync(staged, destination);
    } catch (error) {
      if (fs.existsSync(backup)) fs.renameSync(backup, destination);
      throw error;
    }
    if (fs.existsSync(backup)) fs.rmSync(backup, { recursive: true });
  } finally {
    // Preserve the old output if restoring it also failed.
    if (!fs.existsSync(backup))
      fs.rmSync(dir, { recursive: true, force: true });
  }
}
const assetPattern = /^\/assets\/[\w-]+\.([a-f0-9]{16})\.(?:css|js|json)$/;

function verifyAsset(name, bytes) {
  assert.match(name, assetPattern);
  assert.equal(
    createHash("sha256").update(bytes).digest("hex").slice(0, 16),
    name.split(".")[1],
    name,
  );
}

// Keep the previous two distinct builds alongside current files for cached HTML.
function retainAssets(output, previous, current, series) {
  const directory = path.join(previous, "assets");
  const manifest = path.join(directory, "manifest.json");
  const files = [...current].sort();
  let generations = [];
  if (fs.existsSync(manifest)) {
    const last = JSON.parse(fs.readFileSync(manifest));
    generations = [last.files, ...last.previous];
  } else if (fs.existsSync(directory)) {
    generations = [
      fs
        .readdirSync(directory)
        .map((file) => "/assets/" + file)
        .filter((name) => assetPattern.test(name))
        .sort(),
    ];
  }
  const retained = generations
    .filter((group) => JSON.stringify(group) !== JSON.stringify(files))
    .slice(0, 2);
  for (const name of new Set(retained.flat())) {
    if (current.has(name)) continue;
    assert.match(name, assetPattern);
    const bytes = fs.readFileSync(path.join(previous, name));
    verifyAsset(name, bytes);
    fs.writeFileSync(path.join(output, name), bytes);
  }
  fs.writeFileSync(
    path.join(output, "assets/manifest.json"),
    JSON.stringify({ files, series, previous: retained }),
  );
}

async function verifySeries(read, series, history, agents, today) {
  const dates = Object.keys(history)
    .filter(
      (day) =>
        ![0, 7, 30].includes((Date.parse(today) - Date.parse(day)) / 86400000),
    )
    .sort();
  const expected = {};
  for (const { name, slug } of agents) {
    const points = dates
      .filter((day) => history[day][name])
      .map((day) => {
        const { rank, score, stale } = history[day][name];
        return [day, rank, score, stale];
      });
    if (points.length) expected[slug] = points;
  }
  assert.deepEqual(
    Object.keys(series).sort(),
    Object.keys(expected).sort(),
    "History coverage",
  );
  const entries = Object.entries(series);
  for (let i = 0; i < entries.length; i += 4) {
    await Promise.all(
      entries.slice(i, i + 4).map(async ([slug, file]) => {
        assert.match(file, assetPattern);
        assert.equal(file.split(".")[0], "/assets/" + slug);
        assert(file.endsWith(".json"));
        const bytes = await read(file);
        verifyAsset(file, bytes);
        assert.deepEqual(
          JSON.parse(bytes).sort(([a], [b]) => a.localeCompare(b)),
          expected[slug],
          file,
        );
      }),
    );
  }
}
module.exports = {
  checkLinks,
  pageRevision,
  publish,
  retainAssets,
  verifyAsset,
  verifySeries,
};
