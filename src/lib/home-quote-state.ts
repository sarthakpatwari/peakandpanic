export interface HeroQuote { price: number; pct: number; time: number }

export interface HeroQuoteSnapshot {
  quotes: Record<string, HeroQuote>;
  retained: Record<string, boolean>;
}

export const HERO_QUOTE_IDS = ["nasdaq", "dow", "nifty50", "gold", "brent"] as const;

export function validHeroQuote(value: unknown): value is HeroQuote {
  const quote = value as HeroQuote;
  return Boolean(quote) && Number.isFinite(quote.price) && quote.price > 0
    && Number.isFinite(quote.pct) && Number.isFinite(quote.time) && quote.time > 0;
}

export function mergeHeroQuoteSnapshot(current: HeroQuoteSnapshot, incoming: unknown, cached: Record<string, unknown>): HeroQuoteSnapshot {
  const response = incoming && typeof incoming === "object" ? incoming as Record<string, unknown> : {};
  const quotes: Record<string, HeroQuote> = {};
  const retained: Record<string, boolean> = {};
  for (const id of HERO_QUOTE_IDS) {
    if (validHeroQuote(response[id])) {
      quotes[id] = response[id];
    } else {
      const prior = validHeroQuote(current.quotes[id]) ? current.quotes[id] : cached[id];
      if (validHeroQuote(prior)) {
        quotes[id] = prior;
        retained[id] = true;
      }
    }
  }
  return { quotes, retained };
}
