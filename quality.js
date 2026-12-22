"use strict";

const dayMs = 86400000;
function qualityReport(data, previous, dates) {
  const missing = [];
  const published = new Set(dates);
  for (
    let time = Date.parse(dates.at(-1));
    time < Date.parse(data.date);
    time += dayMs
  ) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (!published.has(day)) missing.push(day);
  }
  const issues = [];
  for (const [name, channels] of Object.entries(data.products)) {
    for (const [channel, source] of Object.entries(channels)) {
      const age = (Date.parse(data.date) - Date.parse(source.asof)) / dayMs;
      if (source.error) {
        issues.push({ name, channel, reason: "stale", age, asof: source.asof });
        continue;
      }
      const prior = previous?.products[name]?.[channel];
      const npm = channel === "npm";
      if (npm && previous?.end === data.end) continue;
      if (
        !npm &&
        (!prior || prior.error || prior.id !== source.id || age !== 0)
      )
        continue;
      // Compare the newest daily npm count to the same weekday, other counters to yesterday.
      if (!npm && Date.parse(data.date) - Date.parse(prior.asof) !== dayMs)
        continue;
      const before = npm ? source.value.at(-8) : prior.value;
      const after = npm ? source.value.at(-1) : source.value;
      const baseline = npm
        ? new Date(Date.parse(data.end) - 7 * dayMs).toISOString().slice(0, 10)
        : prior.asof;
      const change = {
        name,
        channel,
        before,
        after,
        baseline,
        asof: npm ? data.end : source.asof,
      };
      if ((channel === "gh" || channel === "vs") && after < before)
        issues.push({ ...change, reason: "decrease" });
      else if (
        Math.abs(after - before) >= 100 &&
        (after >= 5 * before || after <= before / 5)
      )
        issues.push({ ...change, reason: after > before ? "spike" : "drop" });
    }
  }
  return {
    date: data.date,
    first: dates.at(-1),
    days: dates.length,
    missing,
    issues,
  };
}
module.exports = { qualityReport };
