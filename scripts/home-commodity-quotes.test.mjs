import test from 'node:test';
import assert from 'node:assert/strict';

const { parseQuote, collectQuotes, SYMBOLS } = await import('../src/lib/quotes.ts');
const { quotePresentation } = await import('../src/lib/quote-presentation.ts');
const { observedSegments } = await import('../src/lib/chart-segments.ts');

function fixture(symbol, overrides = {}) {
  return { spark: { result: [{ symbol, response: [{
    meta: { regularMarketPrice: 110, previousClose: 100, regularMarketTime: 1700000000,
      currency: 'USD', exchangeTimezoneName: 'America/New_York', ...overrides },
    indicators: { quote: [{}] },
  }] }] } };
}

for (const symbol of [SYMBOLS.gold, SYMBOLS.brent]) {
  test(`${symbol} uses validated provider previous close when full-day fields are absent`, () => {
    const quote = parseQuote(fixture(symbol), symbol);
    assert.equal(quote.price, 110);
    assert.equal(quote.previousClose, 100);
    assert.equal(quote.change, 10);
    assert.equal(quote.pct, 10);
    assert.deepEqual(quote.series, []);
  });
  test(`${symbol} rejects missing, invalid or inconsistent commodity baselines`, () => {
    assert.throws(() => parseQuote(fixture(symbol, { previousClose: undefined }), symbol));
    assert.throws(() => parseQuote(fixture(symbol, { previousClose: 0 }), symbol));
    assert.throws(() => parseQuote(fixture(symbol, { currency: 'EUR' }), symbol));
    assert.throws(() => parseQuote(fixture(symbol, { fulldayChange: 10 }), symbol));
    assert.throws(() => parseQuote(fixture(symbol, { fulldayChange: 9, fulldayChangePercent: 9 }), symbol));
  });
}

test('index quotes still require provider full-day fields', () => {
  assert.throws(() => parseQuote(fixture(SYMBOLS.nasdaq), SYMBOLS.nasdaq));
});

test('quote presentation marks saved, old, closed-session and future quotes as last available', () => {
  const now = 1_700_000_000_000;
  const time = now / 1000 - 60;
  assert.equal(quotePresentation(time, now, 'open').current, true);
  assert.equal(quotePresentation(time, now, 'open', true).current, false);
  assert.equal(quotePresentation(time, now, 'closed').current, false);
  assert.equal(quotePresentation(time - 600, now, 'open').current, false);
  assert.equal(quotePresentation(time + 180, now, 'open').current, false);
});

test('missing chart observations do not turn into an invented line segment', () => {
  const points = [1, 2, null, 4, 5].map((value, index) => ({ label: String(index), value }));
  assert.deepEqual(observedSegments(points).map((segment) => segment.map((point) => point.index)), [[0, 1], [3, 4]]);
  assert.deepEqual(observedSegments([{ label: 'a', value: 1, kind: 'actual' }, { label: 'b', value: 2, kind: 'projection' }]).map((segment) => segment.length), [1, 1]);
});

test('provider chart with an internal missing observation is withheld while the quote remains available', () => {
  const symbol = SYMBOLS.gold;
  const sample = fixture(symbol);
  const response = sample.spark.result[0].response[0];
  response.timestamp = [1_700_000_000, 1_700_000_300, 1_700_000_600];
  response.indicators.quote[0].close = [108, null, 110];
  const quote = parseQuote(sample, symbol);
  assert.deepEqual(quote.series, []);
});

test('API collector returns valid futures and leaves failed instruments unavailable', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const symbol = new URL(url).searchParams.get('symbols');
    return [SYMBOLS.gold, SYMBOLS.brent].includes(symbol)
      ? { ok: true, json: async () => fixture(symbol) }
      : { ok: false, status: 503 };
  };
  try {
    const { data, providerErrors } = await collectQuotes();
    assert.equal(data.gold?.price, 110);
    assert.equal(data.brent?.price, 110);
    assert.equal(data.nasdaq, null);
    assert.equal(providerErrors.nasdaq, 'Provider quote unavailable');
    assert.equal(providerErrors.gold, undefined);
    assert.equal(providerErrors.brent, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('commodity provider failures expose only safe reason categories', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const symbol = new URL(url).searchParams.get('symbols');
    if (symbol === SYMBOLS.gold) return { ok: false, status: 429 };
    if (symbol === SYMBOLS.brent) return { ok: true, json: async () => fixture(symbol, { previousClose: null }) };
    return { ok: false, status: 503 };
  };
  try {
    const { data, providerErrors } = await collectQuotes();
    assert.equal(data.gold, null);
    assert.equal(data.brent, null);
    assert.equal(providerErrors.gold, 'Quote provider HTTP 429');
    assert.equal(providerErrors.brent, 'Provider commodity fields are invalid');
    assert.equal(providerErrors.nasdaq, 'Provider quote unavailable');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('commodity quote falls back to the second Yahoo host without changing other symbols', async () => {
  const originalFetch = globalThis.fetch;
  const hosts = [];
  globalThis.fetch = async url => {
    const parsed = new URL(url);
    hosts.push(parsed.host);
    if (parsed.searchParams.get('symbols') !== SYMBOLS.gold || parsed.host === 'query2.finance.yahoo.com')
      return { ok: false, status: 503 };
    return { ok: true, json: async () => fixture(SYMBOLS.gold) };
  };
  try {
    const { data } = await collectQuotes();
    assert.equal(data.gold?.price, 110);
    assert.ok(hosts.includes('query2.finance.yahoo.com'));
    assert.ok(hosts.includes('query1.finance.yahoo.com'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
