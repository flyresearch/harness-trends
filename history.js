"use strict";
const { execFileSync } = require("node:child_process");
const { harnessIndex } = require("./site/metrics");

// Git emits a size in bytes followed by the raw blob and a single newline.
// Bound each batch so a long archive never has to fit in memory.
function* snapshots(current, git = execFileSync) {
  const seen = new Set();
  function parse(raw) {
    const snapshot = JSON.parse(raw);
    const day = snapshot.date;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      new Date(day).toISOString().slice(0, 10) !== day
    )
      throw new Error("Invalid UTC snapshot date");
    if (seen.has(day)) return;
    seen.add(day);
    return { snapshot, raw };
  }
  yield parse(current);
  const ids = git(
    "git",
    ["log", "--first-parent", "--format=%H", "--", "site/data.json"],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .filter(Boolean);
  for (let i = 0; i < ids.length; i += 32) {
    const batch = ids.slice(i, i + 32);
    const blobs = git("git", ["cat-file", "--batch"], {
      input: batch.map((id) => id + ":site/data.json\n").join(""),
      maxBuffer: 64 * 1024 * 1024,
    });
    let offset = 0;
    for (const id of batch) {
      const end = blobs.indexOf(10, offset);
      const match = / blob (\d+)$/.exec(blobs.toString("ascii", offset, end));
      if (!match) throw new Error("Missing data snapshot in " + id);
      const next = end + 1 + Number(match[1]);
      const item = parse(blobs.subarray(end + 1, next));
      if (item) yield item;
      offset = next + 1;
    }
  }
}

function buildHistory(current, write, git) {
  const history = {};
  const dates = [];
  let today;
  for (const { snapshot, raw } of snapshots(current, git)) {
    const day = snapshot.date;
    today ??= day;
    if (day > today)
      throw new Error("Snapshot date precedes published history");
    write("dataset/" + day + ".json", raw);
    dates.push(day);
    const age = (Date.parse(today) - Date.parse(day)) / 86400000;
    if (!age || age > 90) continue;
    const tools = Object.entries(snapshot.products).map(([name, values]) => ({
      name,
      ...values,
    }));
    history[day] = Object.fromEntries(
      harnessIndex(tools).map(
        ({ tool, rank, score, stale, coverage, channelSet }) => [
          tool.name,
          { rank, score, stale, coverage, channelSet },
        ],
      ),
    );
  }
  return { history, dates: dates.sort().reverse() };
}

module.exports = { buildHistory };
