const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const auto = JSON.parse(fs.readFileSync(path.join(root, "auto-sector-data.json"), "utf8"));
const page = fs.readFileSync(path.join(root, "src", "app", "sector-pulse", "page.tsx"), "utf8");

test("Consumer tractor context retains the official FADA retail-registration meaning", () => {
  const tractor = auto.categories.tractors;
  assert.equal(tractor.unit, "registrations");
  assert.equal(tractor.current.category, "tractors");
  assert.ok(Number.isFinite(tractor.current.registrations));
  assert.match(tractor.current.reportingPeriod, /^\d{4}-\d{2}$/);
  assert.match(tractor.current.sourceUrl, /^https:\/\/(?:www\.)?fada\.in\//i);
  assert.ok(tractor.history.every((point) => point.available === false || Number.isFinite(point.registrations)));
});

test("Consumer UI labels tractors as a proxy and names missing direct measures", () => {
  assert.match(page, /Tractor retail registrations/);
  assert.match(page, /shown as a rural-demand proxy/i);
  assert.match(page, /Direct indicators still missing/i);
  assert.match(page, /General CPI is not relabelled as food inflation/i);
  assert.match(page, /href="\/inflation-tracker"/);
});
