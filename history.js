// Rebuild HTI from the last published snapshot for each UTC collection day.
const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const { harnessIndex } = require("./site/metrics");
const { date } = require("./site/data.json");
const history = {};
const commits = execFileSync(
  "git",
  ["log", "--first-parent", "--format=%H", "--", "site/data.json"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n");
for (const commit of commits) {
  const snapshot = JSON.parse(
    execFileSync("git", ["show", commit + ":site/data.json"]),
  );
  const age = (Date.parse(date) - Date.parse(snapshot.date)) / 86400000;
  if (age > 90) break;
  if (age <= 0 || history[snapshot.date]) continue;
  const tools = Object.entries(snapshot.products).map(([name, values]) => ({
    name,
    ...values,
  }));
  history[snapshot.date] = Object.fromEntries(
    harnessIndex(tools).map(
      ({ tool, rank, score, stale, coverage, channelSet }) => [
        tool.name,
        { rank, score, stale, coverage, channelSet },
      ],
    ),
  );
}
writeFileSync(
  "site/history.js",
  "const indexHistory = " + JSON.stringify(history, null, 1) + ";\n",
);
