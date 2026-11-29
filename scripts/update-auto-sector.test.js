"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseReleaseText, historyFromReleases, buildHistorySlots, validateMonthlySlots, chartSegments,
  buildDataset, deriveEvPenetration, atomicWrite,
} = require("./auto-sector-automation");

const source = "https://www.fada.in/images/press-release/test.pdf";
const rows = {
  "2W": [200, 100, 200],
  "3W": [100, 100, 80],
  PV: [90, 100, 100],
  TRAC: [100, 100, 100],
  CV: [120, 100, 100],
  Total: [610, 500, 580],
};
const pct = (current, comparison) => ((current / comparison - 1) * 100).toFixed(2);
function fixture(periodLabel = "October’26", overrides = {}) {
  const values = { ...rows, ...overrides };
  return `FEDERATION OF AUTOMOBILE DEALERS ASSOCIATIONS\nFOR IMMEDIATE RELEASE\nFADA Releases ${periodLabel} Vehicle Retail Data\n06th November’26\nAll India Vehicle Retail Data for ${periodLabel}\nCATEGORY Current Previous Prior MoM% YoY%\n${Object.entries(values).map(([name, [current, previous, prior]]) => `${name} ${current} ${previous} ${prior} ${pct(current, previous)}% ${pct(current, prior)}%`).join("\n")}\nSource: FADA Research\nDisclaimer: 1- Vehicle Retail Data has been collated from 1,468 out of 1,469 RTOs in collaboration with Ministry of Road Transport & Highways.\n----- End of Press Release -----`;
}

test("valid monthly update retains current, comparison and calculated changes", () => {
  const release = parseReleaseText(fixture(), source);
  assert.equal(release.reportingPeriod, "2026-10");
  assert.equal(release.categories.passengerVehicles.registrations, 90);
  assert.equal(release.categories.passengerVehicles.previousMonthRegistrations, 100);
  assert.equal(release.categories.passengerVehicles.previousYearRegistrations, 100);
});

test("positive, negative and zero changes remain economic directions, not errors", () => {
  const release = parseReleaseText(fixture(), source);
  assert.equal(Math.sign(release.categories.twoWheelers.momChange), 1);
  assert.equal(Math.sign(release.categories.passengerVehicles.momChange), -1);
  assert.equal(release.categories.tractors.momChange, 0);
});

test("festive-calendar base effect does not alter published arithmetic", () => {
  const release = parseReleaseText(`${fixture()} Festive calendar shifted; comparisons are base-distorted.`, source);
  assert.equal(release.categories.twoWheelers.yoyChange, 0);
});

test("missing category fails closed", () => {
  assert.throws(() => parseReleaseText(fixture().replace(/^CV .*$/m, ""), source), /CV monthly row/);
});

test("conflicting duplicate month is rejected", () => {
  const first = parseReleaseText(fixture(), source);
  const conflicting = parseReleaseText(fixture("October’26", { PV: [91, 100, 100] }), source);
  assert.throws(() => historyFromReleases([first, conflicting]), /Conflicting duplicate/);
});

test("monthly and cumulative table mismatch is rejected", () => {
  assert.throws(() => parseReleaseText(fixture().replace("All India Vehicle Retail Data for October’26", "All India Vehicle Retail Data for FY YTD October’26"), source));
});

test("invalid EV denominator and mismatched EV periods are rejected", () => {
  assert.throws(() => deriveEvPenetration(12, 0, "2026-10", "2026-10"));
  assert.throws(() => deriveEvPenetration(12, 100, "2026-10", "2026-09"));
  assert.equal(deriveEvPenetration(12, 100, "2026-10", "2026-10"), 12);
});

test("older release cannot replace a newer stored dataset", () => {
  const oldRelease = parseReleaseText(fixture("September’26"), source);
  const existing = { status: "live", currentPeriod: "2026-10" };
  const result = buildDataset([oldRelease], { fetchedAt: "new", verifiedAt: "new" }, existing);
  assert.equal(result.changed, false);
  assert.equal(result.dataset, existing);
});

test("partial source failure still builds from independently valid releases", () => {
  const valid = parseReleaseText(fixture(), source);
  const result = buildDataset([valid], { fetchedAt: "now", verifiedAt: "now" });
  assert.equal(result.dataset.currentPeriod, "2026-10");
});

test("complete failure retains last-known-good data", () => {
  const existing = { status: "live", currentPeriod: "2026-10", categories: {} };
  const result = buildDataset([], { fetchedAt: "new", verifiedAt: "new" }, existing);
  assert.equal(result.changed, false);
  assert.equal(result.dataset, existing);
});

test("identical second run preserves timestamps and serialized output", () => {
  const release = parseReleaseText(fixture(), source);
  const first = buildDataset([release], { fetchedAt: "first", verifiedAt: "first" }).dataset;
  const second = buildDataset([release], { fetchedAt: "second", verifiedAt: "second" }, first);
  assert.equal(second.changed, false);
  assert.equal(JSON.stringify(second.dataset), JSON.stringify(first));
});

test("deterministic contract formatting is hydration-safe", () => {
  const release = parseReleaseText(fixture(), source);
  const first = JSON.stringify(buildDataset([release], { fetchedAt: "fixed", verifiedAt: "fixed" }).dataset);
  const second = JSON.stringify(buildDataset([release], { fetchedAt: "fixed", verifiedAt: "fixed" }).dataset);
  assert.equal(first, second);
});

test("atomic replacement failure leaves destination ownership with the previous file", () => {
  const calls = [];
  const fakeFs = { writeFileSync: (file) => calls.push(file), renameSync: () => { throw new Error("rename failed"); } };
  assert.throws(() => atomicWrite("auto-sector-data.json", { ok: true }, fakeFs));
  assert.equal(calls.length, 1);
});

test("October 2025 YoY baseline is explicit and matches the same category", () => {
  const october2025 = parseReleaseText(fixture("October 2025", { PV: [100, 90, 80] }), source);
  const september2026 = parseReleaseText(fixture("September 2026", { PV: [100, 90, 80] }), source);
  const october2026 = parseReleaseText(fixture("October 2026", { PV: [90, 100, 100] }), source);
  const category = buildDataset([october2026, october2025, september2026], { fetchedAt: "now", verifiedAt: "now" }).dataset.categories.passengerVehicles;
  assert.equal(category.previousYearComparable.reportingPeriod, "2025-10");
  assert.equal(category.previousYearComparable.category, "passengerVehicles");
  assert.equal(category.previousYearComparable.registrations, 100);
  assert.equal(category.previousYearComparable.registrations, october2025.categories.passengerVehicles.registrations);
});

test("missing calendar months are represented by explicit unavailable slots", () => {
  const august = parseReleaseText(fixture("August 2026"), source);
  const slots = buildHistorySlots(historyFromReleases([august]), "2026-10", 3);
  assert.deepEqual(slots.map((slot) => [slot.reportingPeriod, slot.available === false]), [["2026-08", false], ["2026-09", true], ["2026-10", true]]);
  assert.equal(slots[1].reportingPeriod, "2026-09");
  assert.equal(slots[1].available, false);
});

test("nonconsecutive monthly history is rejected", () => {
  assert.throws(() => validateMonthlySlots([
    { reportingPeriod: "2026-08", available: true, registrations: 1 },
    { reportingPeriod: "2026-10", available: true, registrations: 2 },
  ]), /nonconsecutive/);
});

test("chart segmentation breaks the line at unavailable months", () => {
  const segments = chartSegments([
    { reportingPeriod: "2026-07", available: true, registrations: 1 },
    { reportingPeriod: "2026-08", available: true, registrations: 2 },
    { reportingPeriod: "2026-09", available: false, registrations: null },
    { reportingPeriod: "2026-10", available: true, registrations: 3 },
  ]);
  assert.deepEqual(segments.map((segment) => segment.map((point) => point.reportingPeriod)), [["2026-07", "2026-08"], ["2026-10"]]);
});

test("release history sorts chronologically", () => {
  const october = parseReleaseText(fixture("October 2026"), source);
  const august = parseReleaseText(fixture("August 2026"), source);
  const september = parseReleaseText(fixture("September 2026"), source);
  assert.deepEqual(historyFromReleases([october, august, september]).map((release) => release.reportingPeriod), ["2026-08", "2026-09", "2026-10"]);
});

test("current and comparable records retain category identity and compatible periods", () => {
  const category = buildDataset([parseReleaseText(fixture(), source)], { fetchedAt: "now", verifiedAt: "now" }).dataset.categories.twoWheelers;
  assert.equal(category.current.category, "twoWheelers");
  assert.equal(category.previousMonthComparable.category, "twoWheelers");
  assert.equal(category.previousYearComparable.category, "twoWheelers");
  assert.equal(category.previousMonthComparable.reportingPeriod, "2026-09");
  assert.equal(category.previousYearComparable.reportingPeriod, "2025-10");
});

test("a restated YoY comparator preserves the original same-month release separately", () => {
  const october2025 = parseReleaseText(fixture("October 2025", { PV: [95, 90, 80] }), source);
  const october2026 = parseReleaseText(fixture("October 2026", { PV: [90, 100, 100] }), source);
  const comparable = buildDataset([october2025, october2026], { fetchedAt: "now", verifiedAt: "now" }).dataset.categories.passengerVehicles.previousYearComparable;
  assert.equal(comparable.registrations, 100);
  assert.equal(comparable.directReleaseRegistrations, 95);
  assert.equal(comparable.reconcilesWithDirectRelease, false);
  assert.equal(comparable.basis, "comparison-column-in-current-release");
});

