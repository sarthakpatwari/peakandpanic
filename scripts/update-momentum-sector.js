/* Private Upstox research updater. Never serve this file or its output publicly. */
const fs = require('node:fs/promises');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT = path.join(ROOT, 'momentum-sector-data.json');
const MASTER = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
const SUSPENDED = 'https://assets.upstox.com/market-quote/instruments/exchange/suspended-instrument.json.gz';
const API = 'https://api.upstox.com/v3/historical-candle/';
const CONDITIONS = [
  'Close > SMA50', 'SMA50 > SMA150', 'SMA150 > SMA200',
  'SMA50 > previous-month SMA200 of completed monthly closes',
  'Close >= 0.85 * max(high, 250 sessions)',
  'Close >= 1.30 * min(high, 250 sessions)',
  '(max(high, 10 sessions) - min(low, 10 sessions)) / close <= 0.08',
  'Volume < 0.75 * SMA(volume, 20)',
  'Close >= 0.95 * max(high, 20 sessions)',
];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

function parseUniverse(master) {
  if (!Array.isArray(master)) throw Error('Invalid instrument master');
  // The daily NSE BOD master is Upstox's available-for-trading universe.
  // The separate suspended file currently overlaps active BOD records, so
  // subtracting its keys would incorrectly eliminate the cash universe.
  const symbols = new Set();
  const duplicates = new Set();
  const universe = [];
  let benchmark;
  for (const i of master) {
    if (i?.exchange === 'NSE' && i.segment === 'NSE_INDEX' && i.instrument_type === 'INDEX' &&
        i.name?.toUpperCase() === 'NIFTY 50' && i.trading_symbol === 'NIFTY') {
      if (benchmark && benchmark.instrumentKey !== i.instrument_key) throw Error('Conflicting NIFTY 50 identities');
      benchmark = { instrumentKey: i.instrument_key, symbol: 'NIFTY 50' };
    }
    if (i?.exchange !== 'NSE' || i.segment !== 'NSE_EQ' || i.instrument_type !== 'EQ') continue;
    const symbol = i.trading_symbol;
    if (typeof symbol !== 'string' || !/^[A-Z0-9&._-]{1,32}$/.test(symbol)) continue;
    if (typeof i.instrument_key !== 'string' || !/^NSE_EQ\|INE[A-Z0-9]{9}$/.test(i.instrument_key)) continue;
    if (i.is_suspended === true) continue;
    if (i.security_type && i.security_type !== 'NORMAL') continue;
    const companyName = typeof i.name === 'string' && i.name.trim() ? i.name.trim() : symbol;
    if (/\b(ETF|EXCHANGE TRADED FUND|MUTUAL FUND|WARRANT|REIT|INVIT)\b/i.test(companyName)) continue;
    if (symbols.has(symbol)) { duplicates.add(symbol); continue; }
    symbols.add(symbol);
    universe.push({ instrumentKey: i.instrument_key, symbol, companyName, exchange: 'NSE', segment: 'NSE_EQ' });
  }
  if (!benchmark || !/^NSE_INDEX\|/.test(benchmark.instrumentKey)) throw Error('NIFTY 50 identity missing from official master');
  const uniqueUniverse = universe.filter(i => !duplicates.has(i.symbol));
  if (!uniqueUniverse.length) throw Error('No validated NSE cash equities');
  return { universe: uniqueUniverse, benchmark };
}

function parseCandles(raw, now = new Date()) {
  if (!Array.isArray(raw) || !raw.length) throw Error('Missing candle history');
  const candles = raw.map(row => {
    if (!Array.isArray(row) || row.length < 6 || typeof row[0] !== 'string') throw Error('Malformed candle');
    const [timestamp, open, high, low, close, volume] = row;
    const date = timestamp.slice(0, 10);
    if (!validDate(date) || !/^\d{4}-\d{2}-\d{2}T/.test(timestamp) || !Number.isFinite(Date.parse(timestamp)) || Date.parse(timestamp) > now.getTime()) throw Error('Invalid candle timestamp');
    if (![open, high, low, close].every(v => typeof v === 'number' && Number.isFinite(v) && v > 0) || high < Math.max(open, close, low) || low > Math.min(open, close, high)) throw Error('Invalid OHLC');
    if (!Number.isSafeInteger(volume) || volume < 0) throw Error('Invalid volume');
    return { date, open, high, low, close, volume };
  });
  const direction = Math.sign(candles.at(-1).date.localeCompare(candles[0].date));
  if (!direction) throw Error('Duplicate candle date');
  if (direction < 0) candles.reverse();
  for (let i = 1; i < candles.length; i++) if (candles[i].date <= candles[i - 1].date) throw Error('Duplicate or unordered candle dates');
  return candles;
}

function aggregateMonths(candles, latestDate) {
  const currentMonth = latestDate.slice(0, 7);
  const months = new Map();
  for (const candle of candles) {
    const month = candle.date.slice(0, 7);
    if (month < currentMonth) months.set(month, candle.close);
  }
  const result = [...months].map(([month, close]) => ({ month, close }));
  for (let i = 1; i < result.length; i++) {
    const [year, month] = result[i - 1].month.split('-').map(Number);
    const expected = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
    if (result[i].month !== expected) throw Error('Missing completed monthly trading history');
  }
  return result;
}

function sma(values, periods) {
  if (values.length < periods || values.slice(-periods).some(v => !Number.isFinite(v))) return null;
  return values.slice(-periods).reduce((a, b) => a + b, 0) / periods;
}

function screenInstrument(instrument, candles, benchmark) {
  if (candles.length < 320 || benchmark.length < 320) throw Error('Fewer than 320 trading sessions');
  const latest = candles.at(-1);
  if (latest.date !== benchmark.at(-1).date) throw Error('Trading date mismatch with NIFTY 50');
  const benchmarkDates = new Set(benchmark.map(c => c.date));
  const stockDates = new Set(candles.map(c => c.date));
  for (const day of benchmark.slice(-320)) if (!stockDates.has(day.date)) throw Error('Missing trading session in latest 320 benchmark sessions');
  for (const day of candles.slice(-320)) if (!benchmarkDates.has(day.date)) throw Error('Unexpected non-benchmark trading session');
  const closes = candles.map(c => c.close);
  const highs = candles.map(c => c.high);
  const lows = candles.map(c => c.low);
  const volumes = candles.map(c => c.volume);
  const monthly = aggregateMonths(candles, latest.date);
  // The screenshot specifies the monthly SMA as it stood one month ago.
  const priorMonths = monthly.slice(0, -1);
  if (priorMonths.length < 200) throw Error('Fewer than 200 completed months before previous month');
  const values = {
    sma50: sma(closes, 50), sma150: sma(closes, 150), sma200: sma(closes, 200),
    priorMonthlySma200: sma(priorMonths.map(m => m.close), 200),
    high250: Math.max(...highs.slice(-250)), minHigh250: Math.min(...highs.slice(-250)),
    high10: Math.max(...highs.slice(-10)), low10: Math.min(...lows.slice(-10)),
    volumeSma20: sma(volumes, 20), high20: Math.max(...highs.slice(-20)),
  };
  if (Object.values(values).some(v => !Number.isFinite(v))) throw Error('Invalid derived metric');
  const conditions = evaluateConditions(latest, values);
  const stockReturn21 = latest.close / candles.at(-22).close - 1;
  const niftyReturn21 = benchmark.at(-1).close / benchmark.at(-22).close - 1;
  const stockReturn63 = latest.close / candles.at(-64).close - 1;
  const niftyReturn63 = benchmark.at(-1).close / benchmark.at(-64).close - 1;
  const benchmarkComparison = { nifty50Close: benchmark.at(-1).close,
    stockReturn21, niftyReturn21, relativeReturn21: stockReturn21 - niftyReturn21,
    stockReturn63, niftyReturn63, relativeReturn63: stockReturn63 - niftyReturn63 };
  return { symbol: instrument.symbol, companyName: instrument.companyName, instrumentKey: instrument.instrumentKey,
    exchange: instrument.exchange, segment: instrument.segment, latestTradingDate: latest.date,
    currentClose: latest.close, volume: latest.volume, conditions, values, benchmarkComparison,
    passed: conditions.every(Boolean) };
}

function evaluateConditions(latest, values) {
  return [
    latest.close > values.sma50,
    values.sma50 > values.sma150,
    values.sma150 > values.sma200,
    values.sma50 > values.priorMonthlySma200,
    latest.close >= values.high250 * .85,
    latest.close >= values.minHigh250 * 1.3,
    (values.high10 - values.low10) / latest.close <= .08,
    latest.volume < values.volumeSma20 * .75,
    latest.close >= values.high20 * .95,
  ];
}

class RateLimiter {
  constructor(now = () => Date.now(), wait = sleep) { this.now = now; this.wait = wait; this.hits = []; }
  async acquire() {
    for (;;) {
      const now = this.now();
      this.hits = this.hits.filter(t => now - t < 1800000);
      const limits = [[1000, 50], [60000, 500], [1800000, 2000]];
      const delay = Math.max(0, ...limits.map(([window, max]) => {
        const recent = this.hits.filter(t => now - t < window);
        return recent.length >= max ? recent[recent.length - max] + window - now + 1 : 0;
      }));
      if (!delay) { this.hits.push(now); return; }
      await this.wait(delay);
    }
  }
}

async function boundedFetch(url, { token, limiter = new RateLimiter(), fetchImpl = fetch, wait = sleep, maxBytes = 30_000_000 } = {}) {
  const parsed = new URL(url);
  if (!((parsed.origin === 'https://api.upstox.com' && parsed.pathname.startsWith('/v3/historical-candle/')) || url === MASTER || url === SUSPENDED)) throw Error('Unapproved Upstox URL');
  for (let attempt = 0; attempt < 5; attempt++) {
    await limiter.acquire();
    let response;
    try {
      response = await fetchImpl(url, { headers: parsed.hostname === 'api.upstox.com' ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    } catch {
      if (attempt === 4) throw Error('Upstox network request failed');
      await wait(500 * 2 ** attempt); continue;
    }
    if (response.status === 429 || response.status >= 500) {
      if (attempt === 4) throw Error(`Upstox HTTP ${response.status} after retries`);
      const retryAfter = Number(response.headers.get('retry-after'));
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 30000) : 500 * 2 ** attempt);
      continue;
    }
    if (!response.ok) throw Error(`Upstox HTTP ${response.status}`);
    const chunks = []; let size = 0;
    for await (const chunk of response.body) { size += chunk.length; if (size > maxBytes) throw Error('Upstox response exceeds size limit'); chunks.push(chunk); }
    return Buffer.concat(chunks);
  }
  throw Error('Upstox request failed');
}

async function getMaster(url, deps) {
  const bytes = await boundedFetch(url, deps);
  const data = gunzipSync(bytes, { maxOutputLength: 120_000_000 });
  const parsed = JSON.parse(data.toString('utf8'));
  if (!Array.isArray(parsed)) throw Error('Invalid Upstox instrument master');
  return parsed;
}

async function getCandles(key, from, to, deps) {
  if (!/^(NSE_EQ\|INE[A-Z0-9]{9}|NSE_INDEX\|[A-Za-z0-9 _-]+)$/.test(key) || !validDate(from) || !validDate(to)) throw Error('Invalid historical request identity');
  const url = `${API}${encodeURIComponent(key)}/days/1/${to}/${from}`;
  const payload = JSON.parse((await boundedFetch(url, { ...deps, maxBytes: 8_000_000 })).toString('utf8'));
  if (payload.status !== 'success' || !Array.isArray(payload.data?.candles)) throw Error('Invalid Upstox candle response');
  return parseCandles(payload.data.candles, deps?.now ? new Date(deps.now()) : new Date());
}

async function getHistory(key, deps) {
  const end = new Date(deps?.now ? deps.now() : Date.now());
  const to = end.toISOString().slice(0, 10);
  // Daily V3 permits up to one decade per request. Two nine-year windows cover 200 completed months.
  const split = new Date(end); split.setUTCFullYear(split.getUTCFullYear() - 9);
  const start = new Date(end); start.setUTCFullYear(start.getUTCFullYear() - 18);
  const a = await getCandles(key, start.toISOString().slice(0, 10), split.toISOString().slice(0, 10), deps);
  const b = await getCandles(key, new Date(split.getTime() + 86400000).toISOString().slice(0, 10), to, deps);
  return parseCandles([...a, ...b].map(c => [`${c.date}T15:30:00+05:30`, c.open, c.high, c.low, c.close, c.volume]), end);
}

async function atomicWrite(filename, data, io = fs) {
  const temp = `${filename}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  let handle;
  try {
    handle = await io.open(temp, 'wx');
    await handle.writeFile(JSON.stringify(data, null, 2) + '\n');
    await handle.sync(); await handle.close(); handle = null;
    await io.rename(temp, filename);
  } finally {
    if (handle) await handle.close();
    await io.rm(temp, { force: true }).catch(() => {});
  }
}

function validateOutput(data) {
  return data?.schemaVersion === 1 && data.sourceProvider === 'Upstox' && data.sourceUrl === MASTER &&
    validDate(data.latestTradingDate) && Number.isSafeInteger(data.universeCount) && data.universeCount > 0 &&
    Number.isSafeInteger(data.passedCount) && Array.isArray(data.results) && data.passedCount === data.results.length &&
    data.results.every(r => r.passed === true && Array.isArray(r.conditions) && r.conditions.length === 9 && r.conditions.every(Boolean) && r.latestTradingDate === data.latestTradingDate && Number.isFinite(r.currentClose) && r.currentClose > 0);
}

async function markStale(filename, reason, io = fs) {
  let old;
  try { old = JSON.parse(await io.readFile(filename, 'utf8')); } catch { return; }
  if (!validateOutput(old)) return;
  await atomicWrite(filename, { ...old, stale: true, failure: reason }, io);
}

async function runUpdater({ token = process.env.UPSTOX_ACCESS_TOKEN, filename = OUTPUT, fetchImpl = fetch, now = () => Date.now(), io = fs } = {}) {
  const deps = { token, fetchImpl, now, limiter: new RateLimiter() };
  try {
    if (!token) throw Error('UPSTOX_ACCESS_TOKEN is missing');
    const master = await getMaster(MASTER, deps);
    const { universe, benchmark } = parseUniverse(master);
    const benchmarkCandles = await getHistory(benchmark.instrumentKey, deps);
    if (benchmarkCandles.length < 320) throw Error('Insufficient NIFTY 50 history');
    const results = [];
    const failures = { insufficientHistory: 0, invalidHistory: 0 };
    for (const instrument of universe) {
      try {
        const candles = await getHistory(instrument.instrumentKey, deps);
        const screened = screenInstrument(instrument, candles, benchmarkCandles);
        if (screened.passed) results.push({ ...screened, source: API, verifiedAt: new Date(now()).toISOString() });
      } catch (error) {
        if (/history|months|session/i.test(error.message)) failures.insufficientHistory++;
        else failures.invalidHistory++;
      }
    }
    if (failures.invalidHistory > 0) throw Error(`${failures.invalidHistory} instruments had invalid or unavailable history; full-universe update withheld`);
    const data = { schemaVersion: 1, sourceProvider: 'Upstox', sourceUrl: MASTER,
      generatedAt: new Date(now()).toISOString(), latestTradingDate: benchmarkCandles.at(-1).date,
      universeCount: universe.length, passedCount: results.length, screenConditions: CONDITIONS, results,
      stale: false, failure: null, skippedInsufficientHistory: failures.insufficientHistory };
    if (!validateOutput(data)) throw Error('Output schema validation failed');
    await atomicWrite(filename, data, io);
    return data;
  } catch (error) {
    const reason = error.message === 'UPSTOX_ACCESS_TOKEN is missing' ? error.message : 'Private Upstox update failed; inspect source connectivity and validation';
    await markStale(filename, reason, io);
    throw Error(reason);
  }
}

if (require.main === module) runUpdater().then(data => console.info(`Private momentum update validated: ${data.passedCount} passing instruments`)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { MASTER, SUSPENDED, CONDITIONS, parseUniverse, parseCandles, aggregateMonths, sma, evaluateConditions, screenInstrument, RateLimiter, boundedFetch, atomicWrite, validateOutput, markStale, runUpdater };
