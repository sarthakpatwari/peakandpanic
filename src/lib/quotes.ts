export const SYMBOLS = {
  nifty50: "^NSEI", banknifty: "^NSEBANK", sensex: "^BSESN", indiavix: "^INDIAVIX",
  nasdaq: "^IXIC", dow: "^DJI", brent: "BZ=F", gold: "GC=F",
} as const;

export interface Quote {
  price: number;
  previousClose: number;
  change: number;
  pct: number;
  time: number;
  series: number[];
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function sessionDate(unixSeconds: number, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(unixSeconds * 1000));
  } catch { return null; }
}

export function parseQuote(payload: unknown, symbol: string): Quote {
  const root = payload as { spark?: { result?: Array<Record<string, unknown>> } };
  const results = Array.isArray(root?.spark?.result) ? root.spark.result : [];
  const item = results.find((entry) => entry.symbol === symbol) ?? results[0];
  const response = Array.isArray(item?.response) ? item.response[0] as Record<string, unknown> : null;
  const meta = response?.meta as Record<string, unknown> | undefined;
  if (!response) throw new Error("Provider quote response is incomplete");
  const indicators = response.indicators as { quote?: Array<{ close?: unknown[] }> } | undefined;
  const quote = indicators?.quote?.[0];
  if (!meta || !quote) throw new Error("Provider quote response is incomplete");

  const price = meta.regularMarketPrice;
  const commodity = symbol === SYMBOLS.gold || symbol === SYMBOLS.brent;
  const hasProviderChange = finite(meta.fulldayChange) && finite(meta.fulldayChangePercent);
  const missingProviderChange = meta.fulldayChange === undefined && meta.fulldayChangePercent === undefined;
  const previousCloseField = meta.previousClose;
  const change = commodity && missingProviderChange && finite(previousCloseField) && finite(price)
    ? price - previousCloseField : meta.fulldayChange;
  const providerPct = commodity && missingProviderChange && finite(previousCloseField) && previousCloseField > 0 && finite(change)
    ? change / previousCloseField * 100 : meta.fulldayChangePercent;
  const time = meta.regularMarketTime;
  if (commodity && (meta.currency !== "USD" || !finite(price) || price <= 0 ||
      !finite(previousCloseField) || previousCloseField <= 0 ||
      (!hasProviderChange && !missingProviderChange) ||
      (hasProviderChange && Math.abs(price - (meta.fulldayChange as number) - previousCloseField) > 0.02))) {
    throw new Error("Provider commodity fields are invalid");
  }
  if (![price, change, providerPct, time].every(finite)) throw new Error("Provider quote fields are invalid");
  const previousClose = (price as number) - (change as number);
  if (!finite(previousClose) || previousClose <= 0) throw new Error("Provider previous close is invalid");
  const pct = (change as number) / previousClose * 100;
  if (!finite(pct) || Math.abs(pct - (providerPct as number)) > 0.02) throw new Error("Provider daily-change fields are inconsistent");

  const closes = Array.isArray(quote.close) ? quote.close : [];
  const timestamps = Array.isArray(response.timestamp) ? response.timestamp : [];
  const points: Array<{ close: number | null; time: number } | null> = [];
  for (let index = 0; index < Math.min(closes.length, timestamps.length); index += 1) {
    points.push(finite(timestamps[index]) ? { close: finite(closes[index]) ? closes[index] as number : null, time: timestamps[index] as number } : null);
  }
  const zone = typeof meta.exchangeTimezoneName === "string" ? meta.exchangeTimezoneName : "UTC";
  const quoteDate = sessionDate(time as number, zone);
  const first = points.findIndex((point) => point?.close !== null && point?.close !== undefined);
  const last = points.findLastIndex((point) => point?.close !== null && point?.close !== undefined);
  const chartDate = last >= 0 ? sessionDate(points[last]!.time, zone) : null;
  const hasInternalGap = first >= 0 && points.slice(first, last + 1).some((point) => point?.close === null || point === null);
  return { price: price as number, previousClose, change: change as number, pct, time: time as number,
    series: quoteDate && chartDate === quoteDate && !hasInternalGap ? points.slice(first, last + 1).map((point) => point!.close as number) : [] };
}

export function parseChartQuote(payload: unknown, symbol: string): Quote {
  const root = payload as { chart?: { result?: Array<Record<string, unknown>> } };
  const result = Array.isArray(root?.chart?.result) ? root.chart.result[0] : null;
  const meta = result?.meta as Record<string, unknown> | undefined;
  if (!meta || meta.symbol !== symbol) throw new Error("Provider quote response is incomplete");
  return parseQuote({ spark: { result: [{ symbol, response: [{ meta, indicators: result?.indicators, timestamp: result?.timestamp }] }] } }, symbol);
}

async function getQuote(symbol: string): Promise<Quote> {
  const commodity = symbol === SYMBOLS.gold || symbol === SYMBOLS.brent;
  const hosts = commodity ? ["query2.finance.yahoo.com", "query1.finance.yahoo.com"] : ["query1.finance.yahoo.com"];
  let lastError: unknown;
  for (const host of hosts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), commodity ? 4_000 : 8_000);
    try {
      const url = `https://${host}/v7/finance/spark?symbols=${encodeURIComponent(symbol)}&range=1d&interval=5m`;
      const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(commodity ? `Quote provider HTTP ${response.status}` : "Quote provider request failed");
      return parseQuote(await response.json(), symbol);
    } catch (error) { lastError = error; }
    finally { clearTimeout(timer); }
  }
  if (commodity) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_000);
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m`;
      const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`Quote provider HTTP ${response.status}`);
      return parseChartQuote(await response.json(), symbol);
    } catch (error) { lastError ??= error; }
    finally { clearTimeout(timer); }
  }
  throw lastError;
}

export async function collectQuotes() {
  const entries = Object.entries(SYMBOLS);
  const settled = await Promise.allSettled(entries.map(([, symbol]) => getQuote(symbol)));
  const data: Record<string, Quote | null> = {};
  const providerErrors: Record<string, string> = {};
  settled.forEach((result, index) => {
    const key = entries[index][0];
    if (result.status === "fulfilled") data[key] = result.value;
    else {
      data[key] = null;
      const reason = result.reason;
      const safeCommodityError = (key === "gold" || key === "brent") && reason instanceof Error &&
        (/^(Provider (commodity fields are invalid|quote fields are invalid|quote response is incomplete|previous close is invalid|daily-change fields are inconsistent)|Quote provider HTTP \d{3})$/.test(reason.message)
          ? reason.message : reason.name === "AbortError" ? "Provider request timed out"
            : reason instanceof TypeError ? "Provider network request failed"
            : reason instanceof SyntaxError ? "Provider response is not JSON" : null);
      providerErrors[key] = safeCommodityError || "Provider quote unavailable";
    }
  });
  return { data, providerErrors };
}
