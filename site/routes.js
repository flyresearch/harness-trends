"use strict";
const originURL = "https://harnesstrends.com";
const rankingPaths = {
  overall: "/rankings/",
  npm: "/rankings/npm/",
  brew: "/rankings/homebrew/",
  gh: "/rankings/github/",
  vs: "/rankings/vscode/",
  py: "/rankings/pypi/",
  momentum: "/rankings/momentum/",
};
const featuredPairs = [
  ["claude-code", "codex"],
  ["claude-code", "gemini-cli"],
  ["codex", "gemini-cli"],
  ["claude-code", "opencode"],
  ["claude-code", "cursor-cli"],
  ["claude-code", "antigravity-cli"],
  ["codex", "opencode"],
  ["codex", "cursor-cli"],
  ["codex", "antigravity-cli"],
  ["gemini-cli", "antigravity-cli"],
  ["claude-code", "github-copilot"],
  ["codex", "github-copilot"],
  ["pi", "opencode"],
  ["pi", "claude-code"],
  ["cursor-cli", "antigravity-cli"],
  ["antigravity-cli", "opencode"],
  ["kiro-cli", "cursor-cli"],
  ["aider", "openhands-cli"],
  ["claude-code", "codex", "gemini-cli"],
  ["claude-code", "opencode", "pi"],
];
const htiPath = "/index/harness-trends-index/";
const pairPath = (pair) => "/compare/" + pair.join("-vs-") + "/";
const toolPath = (slug) => "/tools/" + slug + "/";
const localized = (path, chinese) => (chinese ? "/zh" : "") + path;

const archivePath = "/dataset/archive/";
const archiveMonths = (dates) => [
  ...new Set(dates.map((day) => day.slice(0, 7))),
];
function publicPaths(slugs, dates = [], reports = ["/reports/"]) {
  return [
    "/",
    "/compare/",
    "/history/",
    ...reports,
    "/methodology/",
    htiPath,
    "/about/",
    "/dataset/",
    archivePath,
    ...archiveMonths(dates).map((month) => archivePath + month + "/"),
    ...Object.values(rankingPaths),
    ...slugs.map(toolPath),
    ...featuredPairs.map(pairPath),
  ];
}

function readRoute(pathname, search) {
  const path = pathname.replace(/\/index\.html$/, "/").replace(/^\/zh\//, "/");
  const query = new URLSearchParams(search);
  if (path !== "/") {
    for (const key of ["tool", "method", "channel"]) query.delete(key);
    if (path !== "/compare/") query.delete("compare");
  }
  const pair = featuredPairs.find((items) => pairPath(items) === path);
  const channel = Object.keys(rankingPaths).find(
    (key) => rankingPaths[key] === path,
  );
  if (channel) query.set("channel", channel);
  if (pair) query.set("compare", pair.join(","));
  if (path === "/compare/" && !query.has("compare")) query.set("compare", "");
  if (path.startsWith("/tools/")) query.set("tool", path.split("/")[2]);
  if (path === "/methodology/") query.set("method", "");
  return { path, query };
}

function comparisonPath(slugs) {
  const pair = featuredPairs.find(
    (items) =>
      items.length === slugs.length &&
      items.every((slug) => slugs.includes(slug)),
  );
  return pair ? pairPath(pair) : "/compare/";
}

if (typeof module !== "undefined")
  module.exports = {
    originURL,
    publicPaths,
    featuredPairs,
    localized,
    readRoute,
    comparisonPath,
  };
