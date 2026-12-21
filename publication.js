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
module.exports = { checkLinks, pageRevision, publish };
