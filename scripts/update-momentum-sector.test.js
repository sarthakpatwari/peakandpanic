const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const m = require('./update-momentum-sector');

const candle = (day, close = 100, volume = 100) => [`2026-01-${String(day).padStart(2, '0')}T15:30:00+05:30`, close, close + 2, close - 2, close, volume];
test('rejects malformed, duplicate, future and invalid-volume candles', () => {
  assert.throws(() => m.parseCandles([[null, 1, 2, 1, 1, 1]]), /Malformed/);
  assert.throws(() => m.parseCandles([candle(1), candle(1)]), /Duplicate/);
  assert.throws(() => m.parseCandles([candle(1, 100, -1)]), /volume/);
  assert.throws(() => m.parseCandles([candle(1)], new Date('2025-01-01')), /timestamp/);
  assert.throws(() => m.parseCandles([]), /Missing/);
});
test('official NSE identity filter excludes wrong exchanges, funds and duplicates', () => {
  const n = { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INE002A01018', trading_symbol: 'RELIANCE', name: 'Reliance Industries' };
  const benchmark = { exchange: 'NSE', segment: 'NSE_INDEX', instrument_type: 'INDEX', instrument_key: 'NSE_INDEX|Nifty 50', trading_symbol: 'NIFTY', name: 'Nifty 50' };
  assert.deepEqual(m.parseUniverse([n, { ...n, exchange: 'BSE' }, { ...n, trading_symbol: 'ETF', name: 'Some ETF' }, benchmark]).universe.map(i => i.symbol), ['RELIANCE']);
  assert.throws(() => m.parseUniverse([n, n, benchmark]), /No validated/);
  assert.throws(() => m.parseUniverse([n]), /NIFTY 50/);
  assert.throws(() => m.parseUniverse([{ ...n, instrument_key: 'fake' }, benchmark]), /No validated/);
});
test('SMA and completed-month aggregation use exact observations', () => {
  assert.equal(m.sma([1, 2, 3, 4], 3), 3);
  assert.equal(m.sma([1], 3), null);
  const history = [{ date: '2025-11-01', close: 1 }, { date: '2025-11-30', close: 2 }, { date: '2025-12-30', close: 3 }, { date: '2026-01-01', close: 4 }];
  assert.deepEqual(m.aggregateMonths(history, '2026-01-01'), [{ month: '2025-11', close: 2 }, { month: '2025-12', close: 3 }]);
  assert.throws(() => m.aggregateMonths([{ date: '2025-10-01', close: 1 }, { date: '2025-12-01', close: 2 }], '2026-01-01'), /Missing completed monthly/);
});
test('all nine reference conditions can pass and each fails independently', () => {
  const latest = { close: 150, volume: 10 };
  const values = { sma50: 140, sma150: 130, sma200: 120, priorMonthlySma200: 100,
    high250: 160, minHigh250: 100, high10: 155, low10: 145, volumeSma20: 20, high20: 155 };
  assert.deepEqual(m.evaluateConditions(latest, values), Array(9).fill(true));
  const altered = [
    [{ close: 140 }, {}], [{}, { sma150: 140 }], [{}, { sma200: 130 }],
    [{}, { priorMonthlySma200: 140 }], [{}, { high250: 180 }],
    [{}, { minHigh250: 120 }], [{}, { low10: 130 }],
    [{ volume: 15 }, {}], [{}, { high20: 160 }],
  ];
  altered.forEach(([closePatch, valuePatch], index) => {
    const outcome = m.evaluateConditions({ ...latest, ...closePatch }, { ...values, ...valuePatch });
    assert.equal(outcome[index], false, `condition ${index + 1}`);
  });
});
test('screen requires full daily and 200 completed prior months', () => {
  const c = [{ date: '2026-01-01', close: 100, high: 102, low: 98, volume: 10 }];
  assert.throws(() => m.screenInstrument({ symbol: 'X' }, c, c), /320/);
  const many = Array.from({ length: 320 }, (_, i) => ({ ...c[0], date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10) }));
  assert.throws(() => m.screenInstrument({ symbol: 'X' }, many, many), /200 completed months/);
});
test('429 retries with backoff and failed API requests are clear', async () => {
  const limiter = { acquire: async () => {} }; const waits = []; let calls = 0;
  const fetchImpl = async () => { calls++; return calls === 1 ? { status: 429, headers: { get: () => null } } : { ok: true, status: 200, body: [Buffer.from('{}')] }; };
  const result = await m.boundedFetch(m.MASTER, { limiter, fetchImpl, wait: async ms => waits.push(ms) });
  assert.equal(result.toString(), '{}'); assert.equal(calls, 2); assert.deepEqual(waits, [500]);
  await assert.rejects(m.boundedFetch(m.MASTER, { limiter, fetchImpl: async () => { throw Error('secret'); }, wait: async () => {} }), /network request failed/);
});
test('missing token marks valid last-known-good stale without erasing results', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'momentum-test-')); const filename = path.join(dir, 'data.json');
  const old = { schemaVersion: 1, sourceProvider: 'Upstox', sourceUrl: m.MASTER, latestTradingDate: '2026-01-01', universeCount: 1, passedCount: 1, results: [{ passed: true, conditions: Array(9).fill(true), latestTradingDate: '2026-01-01', currentClose: 100 }], stale: false, generatedAt: '2026-01-02T00:00:00Z' };
  try { await fs.writeFile(filename, JSON.stringify(old)); await assert.rejects(m.runUpdater({ token: '', filename }), /UPSTOX_ACCESS_TOKEN is missing/); const current = JSON.parse(await fs.readFile(filename, 'utf8')); assert.equal(current.stale, true); assert.deepEqual(current.results, old.results); assert.equal(current.generatedAt, old.generatedAt); } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('atomic replacement failure preserves original file', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'momentum-test-')); const filename = path.join(dir, 'data.json');
  try { await fs.writeFile(filename, 'original'); await assert.rejects(m.atomicWrite(filename, { a: 1 }, { ...fs, rename: async () => { throw Error('rename failed'); } }), /rename failed/); assert.equal(await fs.readFile(filename, 'utf8'), 'original'); } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('public display defaults off and Upstox remains private', () => {
  assert.equal(process.env.MOMENTUM_PUBLIC_DISPLAY_APPROVED === 'true', false);
  assert.match(require('node:fs').readFileSync(path.join(__dirname, '../src/lib/momentum/upstox.ts'), 'utf8'), /provider !== "Upstox"/);
});
