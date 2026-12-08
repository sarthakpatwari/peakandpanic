const test = require("node:test");
const assert = require("node:assert/strict");
const fiscal = require("../fiscal-data.json");
const registry = require("../sector-data.json");

test("Sector Pulse fiscal context reuses the validated Union Government contract", () => {
  assert.equal(fiscal.government.level, "Union Government");
  assert.equal(fiscal.monthly.classification, "unaudited provisional");
  assert.equal(fiscal.monthly.coverage, "year-to-date");
  assert.equal(fiscal.monthly.cumulative, true);
  const route = registry.sectors.find((sector) => sector.id === "government-fiscal-context");
  assert.equal(route.relatedRoute, "/fiscal-tracker");
});

test("CGA fiscal observations reconcile before they are presented", () => {
  const actual = fiscal.monthly.actuals;
  assert.equal(actual.totalNonDebtReceipts.value, actual.revenueReceipts.value + actual.nonDebtCapitalReceipts.value);
  assert.equal(actual.totalExpenditure.value, actual.revenueExpenditure.value + actual.capitalExpenditure.value);
  assert.equal(actual.fiscalDeficit.value, actual.totalExpenditure.value - actual.totalNonDebtReceipts.value);
  assert.equal(actual.revenueDeficit.value, actual.revenueExpenditure.value - actual.revenueReceipts.value);
  for (const item of Object.values(actual)) {
    assert.match(item.source.sourceUrl, /^https:\/\/cga\.nic\.in\//);
    assert.equal(item.referencePeriod, fiscal.referencePeriod);
    assert.equal(item.estimateClass, "unaudited-provisional-actual");
  }
});

test("fiscal deficit Budget Estimate ratio retains compatible provenance", () => {
  const calculation = fiscal.calculations.fiscalDeficitPercentOfBudgetEstimate;
  assert.equal(calculation.numerator.fiscalYear, calculation.denominator.fiscalYear);
  assert.equal(calculation.numerator.unit, calculation.denominator.unit);
  assert.equal(calculation.numerator.estimateClass, "unaudited-provisional-actual");
  assert.equal(calculation.denominator.estimateClass, "budget-estimate");
  const expected = calculation.numerator.value / calculation.denominator.value * 100;
  assert.ok(Math.abs(expected - calculation.unroundedResult) < 1e-12);
});
