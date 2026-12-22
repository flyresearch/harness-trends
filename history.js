"use strict";
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { harnessIndex, htiVersion, htiReleases } = require("./site/metrics");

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

function snapshotVersion(snapshot, raw) {
  const catalog = Object.keys(snapshot.products)
    .sort()
    .map((name) => {
      const channels = snapshot.products[name];
      return [
        name,
        Object.keys(channels)
          .sort()
          .map((key) => [key, channels[key].id]),
      ];
    });
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  return {
    htiVersion:
      htiReleases.findLast((release) => release.from <= snapshot.date)
        ?.version ?? null,
    catalog: digest(JSON.stringify(catalog)),
    snapshot: digest(raw),
    npmEnd: snapshot.end,
    tools: catalog.length,
  };
}

function buildHistory(current, write, git) {
  const versions = {};
  let previous;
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
    versions[day] = snapshotVersion(snapshot, raw);
    if (day < today && (!previous || day > previous.date)) previous = snapshot;
    const age = (Date.parse(today) - Date.parse(day)) / 86400000;
    if (!age || age > 90) continue;
    const tools = Object.entries(snapshot.products).map(([name, values]) => ({
      name,
      ...values,
    }));
    history[day] = Object.fromEntries(
      harnessIndex(tools).map(
        ({ tool, rank, score, stale, coverage, channelSet, sourceIds }) => [
          tool.name,
          {
            rank,
            score,
            stale,
            coverage,
            channelSet,
            sourceIds,
            npmEnd: snapshot.end,
          },
        ],
      ),
    );
  }
  write(
    "dataset/versions.json",
    JSON.stringify(
      { recalculatedWith: htiVersion, hash: "SHA-256", snapshots: versions },
      null,
      1,
    ) + "\n",
  );
  return {
    history,
    dates: dates.sort().reverse(),
    previous,
    catalog: versions[today].catalog,
  };
}

module.exports = { buildHistory, snapshotVersion };
