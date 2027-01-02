"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSessionState } from "@/lib/market-calendar";
import { displayTimestamp } from "@/lib/display-date";
import { quotePresentation } from "@/lib/quote-presentation";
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
function EquityCard({ id, name, exchange, quote, retained = false, now, hasLoaded, primary = false, demo = false }: { id: string; name: string; exchange: "US" | "IN"; quote?: HeroQuote; retained?: boolean; now: number; hasLoaded: boolean; primary?: boolean; demo?: boolean }) {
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
  const presentation = quote && !demo ? quotePresentation(quote.time, now, session.state, retained) : null;
  const body = <><div className="m-header"><span className="m-name">{name}</span></div><div className="m-session"><span className="m-dot" aria-hidden="true" /><span>{session.state === "open" ? "Market open" : session.state === "closed" ? "Market closed" : "Status unknown"}</span></div><div className="m-body"><span className="m-price">{quote ? quote.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</span>{quote && <span className={`m-chg ${positive ? "pos" : "neg"}`}>{positive ? "+" : ""}{quote.pct.toFixed(2)}%</span>}</div>{quote && !demo ? <time className="m-quote-time" dateTime={new Date(quote.time * 1000).toISOString()}>{presentation!.label} · {displayTimestamp(quote.time * 1000)}</time> : !quote && !demo && <span className="m-quote-time">{hasLoaded ? "Data unavailable" : "Loading quotes"}</span>}</>;
  return primary ? <Link href="/india-markets" className="m-node m-node--primary" data-session={session.state} data-state={quote ? "quote" : "unavailable"} aria-label={`${name}, ${quote ? `${quote.price}, ${quote.pct}%. ${presentation?.label ?? "Demo quote"}. ${demo ? "Simulated" : `As of ${displayTimestamp(quote.time * 1000)}`}` : "market data unavailable"}`}>{body}</Link> : <div className="m-node" data-session={session.state} data-state={quote ? "quote" : "unavailable"}>{body}</div>;
}

export default function HeroMarkets({ demo = false }: { demo?: boolean }) {
  const [snapshot, setSnapshot] = useState<HeroQuoteSnapshot>({ quotes: demo ? DEMO_QUOTES : {}, retained: {} });
  const [hasLoaded, setHasLoaded] = useState(demo);
  const [now, setNow] = useState(0);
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
          setNow(Date.now());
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
      <div className="m-group m-location--us">{nodes.slice(0, 2).map((node) => <EquityCard key={node.id} {...node} quote={quotes[node.id]} retained={retained[node.id]} now={now} hasLoaded={hasLoaded} demo={demo} />)}</div>
      <div className="m-location--india"><EquityCard {...nodes[2]} quote={quotes.nifty50} retained={retained.nifty50} now={now} hasLoaded={hasLoaded} primary demo={demo} /></div>
      <section className="m-benchmarks" style={{ bottom: "5%", left: "38%" }}><div className="m-panel-header"><h2 className="m-panel-title">COMMODITY BENCHMARKS</h2></div>{[{ id: "gold", name: "Gold futures" }, { id: "brent", name: "Brent futures" }].map((item) => {
        const quote = quotes[item.id]; const positive = quote ? quote.pct >= 0 : false;
        return <div className="m-benchmark-row" key={item.id}><div className="m-header"><span className="m-dot" aria-hidden="true" /><span className="m-name">{item.name}</span></div><div className="m-body"><span className="m-price">{quote ? `$${quote.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : hasLoaded ? "Data unavailable" : "Loading…"}</span>{quote && <span className={`m-chg ${positive ? "pos" : "neg"}`}>{positive ? "+" : ""}{quote.pct.toFixed(2)}%</span>}</div>{quote && !demo && <time className="m-quote-time" dateTime={new Date(quote.time * 1000).toISOString()}>{quotePresentation(quote.time, now, undefined, retained[item.id]).label} · {displayTimestamp(quote.time * 1000)}</time>}</div>;
      })}</section>
    </div>{demo && <p className="demo-notice">Demo — sample data. All session states are simulated.</p>}
  </div>;
}
