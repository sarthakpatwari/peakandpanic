"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSessionState } from "@/lib/market-calendar";
import { displayTimestamp } from "@/lib/display-date";
import { HERO_QUOTE_IDS, mergeHeroQuoteSnapshot, validHeroQuote, type HeroQuote, type HeroQuoteSnapshot } from "@/lib/home-quote-state";
import "./MarketQuoteLight.css";

const DEMO_QUOTES: Record<string, HeroQuote> = {
  nasdaq: { price: 18342.90, pct: 0.62, time: 0 }, dow: { price: 42863.86, pct: -0.21, time: 0 },
  brent: { price: 78.25, pct: 1.14, time: 0 }, gold: { price: 2654.40, pct: 0.38, time: 0 },
  nifty50: { price: 25014.60, pct: 0.44, time: 0 },
};
const DEMO_SESSIONS: Record<string, "open" | "closed" | "unknown"> = { nasdaq: "open", dow: "closed", nifty50: "unknown", brent: "unknown", gold: "unknown" };
const nodes = [
  { id: "nasdaq", name: "NASDAQ", exchange: "US" as const }, { id: "dow", name: "Dow Jones", exchange: "US" as const },
  { id: "nifty50", name: "NIFTY 50", exchange: "IN" as const },
] as const;

function TimeIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
}

function QuoteTimeDetails({ name, quote, retained }: { name: string; quote: HeroQuote; retained: boolean }) {
  const observedAt = displayTimestamp(quote.time * 1000);
  return <details className="m-quote-details">
    <summary className={`m-quote-details__trigger${retained ? " m-quote-details__trigger--stale" : ""}`} aria-label={`${name}: ${retained ? "stale data; " : ""}show quote timestamp`} title={`Quote recorded ${observedAt}`}>
      {retained ? <span className="m-stale-data">Stale data</span> : <TimeIcon />}
    </summary>
    <time className="m-quote-details__time" dateTime={new Date(quote.time * 1000).toISOString()}>Quote as of {observedAt}</time>
  </details>;
}

function EquityCard({ id, name, exchange, quote, retained = false, hasLoaded, primary = false, demo = false }: { id: string; name: string; exchange: "US" | "IN"; quote?: HeroQuote; retained?: boolean; hasLoaded: boolean; primary?: boolean; demo?: boolean }) {
  const [calculated, setCalculated] = useState<ReturnType<typeof getSessionState>>({ state: "unknown", reason: "initializing" });
  useEffect(() => {
    const refresh = () => setCalculated(getSessionState(exchange));
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [exchange]);
  const session = demo ? { state: DEMO_SESSIONS[id], reason: "simulated" } : calculated;
  const positive = quote ? quote.pct >= 0 : false;
  const body = <><div className="m-header"><span className="m-name">{name}</span></div><div className="m-session"><span className="m-dot" aria-hidden="true" /><span>{session.state === "open" ? "Market open" : session.state === "closed" ? "Market closed" : "Status unknown"}</span></div><div className="m-body"><span className={`m-price${!quote && !demo ? " m-price--unavailable" : ""}`}>{quote ? quote.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : demo ? "—" : hasLoaded ? "Data unavailable" : "Loading quotes"}</span>{quote && <span className={`m-chg ${positive ? "pos" : "neg"}`}>{positive ? "+" : ""}{quote.pct.toFixed(2)}%</span>}</div></>;
  return <div className={`m-node${primary ? " m-node--primary" : ""}`} data-session={session.state} data-state={quote ? "quote" : "unavailable"}>
    {primary ? <Link href="/india-markets" className="m-node-content" aria-label={`${name}, ${quote ? `${quote.price}, ${quote.pct}%. ${retained ? "Stale data." : ""}` : "market data unavailable"} Open India Markets`}>{body}</Link> : <div className="m-node-content">{body}</div>}
    {quote && !demo && <QuoteTimeDetails name={name} quote={quote} retained={retained} />}
  </div>;
}

export default function HeroMarkets({ demo = false }: { demo?: boolean }) {
  const [snapshot, setSnapshot] = useState<HeroQuoteSnapshot>({ quotes: demo ? DEMO_QUOTES : {}, retained: {} });
  const [hasLoaded, setHasLoaded] = useState(demo);
  useEffect(() => {
    if (demo) return;
    let active = true;
    const cached: Record<string, unknown> = {};
    for (const id of HERO_QUOTE_IDS) {
      try { cached[id] = JSON.parse(localStorage.getItem(`pp-home-quote-${id}`) || "null"); }
      catch { cached[id] = null; }
    }
    async function load() {
      let incoming: unknown;
      try {
        const response = await fetch("/api/quotes", { cache: "no-store" });
        if (!response.ok) throw new Error("quotes unavailable");
        const payload = await response.json();
        incoming = payload.data;
        for (const id of HERO_QUOTE_IDS) {
          const candidate = incoming && typeof incoming === "object" ? (incoming as Record<string, unknown>)[id] : null;
          if (validHeroQuote(candidate)) {
            cached[id] = candidate;
            try { localStorage.setItem(`pp-home-quote-${id}`, JSON.stringify(candidate)); } catch {}
          }
        }
      } catch {
        // Retain the last validated response or saved quote per instrument.
      } finally {
        if (active) {
          setSnapshot((current) => mergeHeroQuoteSnapshot(current, incoming, cached));
          setHasLoaded(true);
        }
      }
    }
    load();
    const timer = window.setInterval(load, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [demo]);
  const { quotes, retained } = snapshot;
  return <div className="hero-image" id="hero-map-viewport"><div className="map-scroll"><div className="hero-map-stage"><img className="hero-base-bg" width={1774} height={887} src="/images/pp-world-map-navy-outlines.png" alt="Frosted world map with slate-blue coastlines" /></div></div>
    <div className="market-nodes-container" role="region" aria-label="Market snapshots">
      <div className="m-group m-location--us">{nodes.slice(0, 2).map((node) => <EquityCard key={node.id} {...node} quote={quotes[node.id]} retained={retained[node.id]} hasLoaded={hasLoaded} demo={demo} />)}</div>
      <div className="m-location--india"><EquityCard {...nodes[2]} quote={quotes.nifty50} retained={retained.nifty50} hasLoaded={hasLoaded} primary demo={demo} /></div>
      <section className="m-benchmarks" style={{ bottom: "5%", left: "38%" }}><div className="m-panel-header"><h2 className="m-panel-title">COMMODITY BENCHMARKS</h2></div>{[{ id: "gold", name: "Gold futures" }, { id: "brent", name: "Brent futures" }].map((item) => {
        const quote = quotes[item.id]; const positive = quote ? quote.pct >= 0 : false;
        return <div className="m-benchmark-row" key={item.id}><div className="m-header"><span className="m-dot" aria-hidden="true" /><span className="m-name">{item.name}</span></div><div className="m-body"><span className="m-price">{quote ? `$${quote.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : hasLoaded ? "Data unavailable" : "Loading…"}</span>{quote && <span className={`m-chg ${positive ? "pos" : "neg"}`}>{positive ? "+" : ""}{quote.pct.toFixed(2)}%</span>}</div>{quote && retained[item.id] && <span className="m-stale-data m-stale-data--commodity">Stale data</span>}</div>;
      })}
        {!demo && (quotes.gold || quotes.brent) && <details className="m-benchmark-times"><summary aria-label="Show gold and Brent quote timestamps" title="Show quote timestamps"><TimeIcon /></summary><div className="m-benchmark-times__content">{[{ id: "gold", name: "Gold futures" }, { id: "brent", name: "Brent futures" }].map((item) => { const quote = quotes[item.id]; return quote && <time key={item.id} dateTime={new Date(quote.time * 1000).toISOString()}>{item.name}: {displayTimestamp(quote.time * 1000)}</time>; })}</div></details>}
      </section>
    </div>{demo && <p className="demo-notice">Demo — sample data. All session states are simulated.</p>}
  </div>;
}
