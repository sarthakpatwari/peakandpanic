import test from "node:test";
import assert from "node:assert/strict";

const { getSessionState } = await import("../src/lib/market-calendar.ts");
const stateAt = (exchange, instant) => getSessionState(exchange, new Date(instant));

test("normal 2027 weekdays use each exchange's regular session", () => {
  assert.deepEqual(stateAt("IN", "2027-01-04T04:00:00Z"), { state: "open", reason: "regular_session" });
  assert.deepEqual(stateAt("US", "2027-01-04T15:00:00Z"), { state: "open", reason: "regular_session" });
  assert.deepEqual(stateAt("IN", "2027-01-04T11:00:00Z"), { state: "closed", reason: "after_close" });
  assert.deepEqual(stateAt("US", "2027-01-04T22:00:00Z"), { state: "closed", reason: "after_close" });
});

const indiaHolidays = [
  "2027-01-26", "2027-03-10", "2027-03-22", "2027-03-26", "2027-04-14",
  "2027-04-15", "2027-04-19", "2027-05-17", "2027-06-16",
];
for (const day of indiaHolidays) {
  test(`NSE is closed on ${day}`, () => {
    assert.deepEqual(stateAt("IN", `${day}T12:00:00Z`), { state: "closed", reason: "holiday" });
  });
}

test("NSE's 2027 Muhurat session remains unknown until official timings are published", () => {
  assert.deepEqual(stateAt("IN", "2027-10-29T12:00:00Z"), { state: "unknown", reason: "special_session_untimed" });
});

const usHolidays = [
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
];
for (const day of usHolidays) {
  test(`NYSE and Nasdaq are closed on ${day}`, () => {
    assert.deepEqual(stateAt("US", `${day}T12:00:00Z`), { state: "closed", reason: "holiday" });
  });
}

test("2027 US post-Thanksgiving session closes at 1 p.m. Eastern", () => {
  assert.equal(stateAt("US", "2027-11-26T17:59:00Z").state, "open");
  assert.deepEqual(stateAt("US", "2027-11-26T18:00:00Z"), { state: "closed", reason: "after_close" });
});

test("weekends remain closed in both markets", () => {
  for (const exchange of ["IN", "US"]) {
    assert.deepEqual(stateAt(exchange, "2027-01-02T12:00:00Z"), { state: "closed", reason: "weekend" });
    assert.deepEqual(stateAt(exchange, "2027-01-03T12:00:00Z"), { state: "closed", reason: "weekend" });
  }
});

test("India session boundaries use Kolkata local time", () => {
  assert.deepEqual(stateAt("IN", "2027-01-04T03:44:00Z"), { state: "closed", reason: "before_open" });
  assert.equal(stateAt("IN", "2027-01-04T03:45:00Z").state, "open");
  assert.equal(stateAt("IN", "2027-01-04T09:59:00Z").state, "open");
  assert.deepEqual(stateAt("IN", "2027-01-04T10:00:00Z"), { state: "closed", reason: "after_close" });
  assert.equal(stateAt("IN", "2027-01-03T18:29:00Z").reason, "weekend");
  assert.equal(stateAt("IN", "2027-01-03T18:30:00Z").reason, "before_open");
});

test("US session boundaries use New York local time in winter and summer", () => {
  assert.equal(stateAt("US", "2027-01-04T14:29:00Z").reason, "before_open");
  assert.equal(stateAt("US", "2027-01-04T14:30:00Z").state, "open");
  assert.equal(stateAt("US", "2027-01-04T20:59:00Z").state, "open");
  assert.equal(stateAt("US", "2027-01-04T21:00:00Z").reason, "after_close");
  assert.equal(stateAt("US", "2027-07-06T13:29:00Z").reason, "before_open");
  assert.equal(stateAt("US", "2027-07-06T13:30:00Z").state, "open");
  assert.equal(stateAt("US", "2027-07-06T20:00:00Z").reason, "after_close");
  assert.equal(stateAt("US", "2027-01-01T04:59:00Z").reason, "after_close");
  assert.equal(stateAt("US", "2027-01-01T05:00:00Z").reason, "holiday");
});

test("2026 holiday, special-session and early-close behavior is unchanged", () => {
  assert.deepEqual(stateAt("IN", "2026-01-26T05:00:00Z"), { state: "closed", reason: "holiday" });
  assert.deepEqual(stateAt("US", "2026-01-19T16:00:00Z"), { state: "closed", reason: "holiday" });
  assert.equal(stateAt("IN", "2026-02-01T04:00:00Z").state, "open");
  assert.equal(stateAt("IN", "2026-02-01T09:30:00Z").reason, "after_close");
  assert.equal(stateAt("IN", "2026-11-08T05:00:00Z").reason, "special_session_untimed");
  assert.equal(stateAt("US", "2026-11-27T17:59:00Z").state, "open");
  assert.equal(stateAt("US", "2026-11-27T18:00:00Z").reason, "after_close");
});

test("years without a verified calendar remain unknown", () => {
  assert.deepEqual(stateAt("IN", "2028-01-03T05:00:00Z"), { state: "unknown", reason: "no_calendar_for_year" });
  assert.deepEqual(stateAt("US", "2028-01-03T16:00:00Z"), { state: "unknown", reason: "no_calendar_for_year" });
});
