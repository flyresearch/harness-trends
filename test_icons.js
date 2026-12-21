const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { toolSlug, iconPath } = require("./site/brief.js");
const { products } = require("./site/data.json");

test("every tool has a local image and only the two Kimi listings share one", () => {
  const seen = new Map();
  for (const name of Object.keys(products)) {
    const path = iconPath(toolSlug(name));
    assert.match(path, /^icons\/[a-z0-9-]+\.(png|svg)$/);
    const b = readFileSync("site/" + path);
    const image = b.toString("base64");
    if (seen.has(image))
      assert.deepEqual([seen.get(image), name].sort(), [
        "Kimi CLI (legacy)",
        "Kimi Code",
      ]);
    seen.set(image, name);
    if (path.endsWith(".png")) {
      assert.equal(b.toString("hex", 0, 8), "89504e470d0a1a0a");
      assert.ok(Math.min(b.readUInt32BE(16), b.readUInt32BE(20)) >= 58);
    } else {
      const svg = b.toString();
      assert.match(svg, /<svg\b/);
      assert.doesNotMatch(
        svg,
        /<(?:script|foreignObject|image)\b|\son\w+\s*=|@import|(?:href=|url\()[\s"']*(?:https?:|\/\/|data:)/i,
      );
    }
  }
});
