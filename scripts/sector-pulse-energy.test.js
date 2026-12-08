const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const travel = JSON.parse(fs.readFileSync(path.join(root, "travel-sector-data.json"), "utf8"));
const page = fs.readFileSync(path.join(root, "src", "app", "sector-pulse", "page.tsx"), "utf8");

test("Energy reuses only compatible official PPAC monthly demand observations", () => {
  for (const id of ["petrolDemand", "dieselDemand"]) {
    const indicator = travel.indicators[id];
    assert.equal(indicator.frequency, "monthly");
    assert.equal(indicator.unit, "thousand metric tonnes");
    assert.match(indicator.sourceUrl, /^https:\/\/(?:www\.)?ppac\.gov\.in\//i);
    assert.ok(Number.isFinite(indicator.value) && indicator.value >= 0);
    assert.match(indicator.reportingPeriod, /^\d{4}-\d{2}$/);
    assert.ok(indicator.history.every((point) => point.value === null || (Number.isFinite(point.value) && point.value >= 0)));
  }
});

test("Energy UI keeps petroleum demand separate from unintegrated measures", () => {
  assert.match(page, /energyDemandIndicators/);
  assert.match(page, /monthly domestic petroleum-product consumption in thousand metric tonnes/i);
  assert.match(page, /Brent, Indian crude basket, natural-gas pricing, refinery throughput and margins, power demand and renewable additions remain unavailable/i);
  assert.doesNotMatch(page, /energyDemandIndicators.*aviationTurbineFuelDemand/s);
});
