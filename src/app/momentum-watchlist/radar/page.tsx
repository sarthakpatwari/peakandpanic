import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import styles from "../Momentum.module.css";
import { getPrivateMomentumStatus } from "@/lib/momentum/upstox";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Momentum Radar | Peak and Panic",
  description: "A source-led technical screen for Indian equities. Data integration is being validated.",
};

const conditions = [
  "Daily Close > Daily SMA(Daily Close, 50)",
  "Daily SMA(Daily Close, 50) > Daily SMA(Daily Close, 150)",
  "Daily SMA(Daily Close, 150) > Daily SMA(Daily Close, 200)",
  "Daily SMA(Daily Close, 50) > SMA(Monthly Close, 200) as of one month ago",
  "Daily Close ≥ 0.85 × Daily Max(250, Daily High)",
  "Daily Close ≥ 1.3 × Daily Min(250, Daily High)",
  "[Daily Max(10, Daily High) − Daily Min(10, Daily Low)] ÷ Daily Close ≤ 0.08",
  "Daily Volume < 0.75 × Daily SMA(Daily Volume, 20)",
  "Daily Close ≥ 0.95 × Daily Max(20, Daily High)",
];

export default async function MomentumRadarPage() {
  const privateStatus = await getPrivateMomentumStatus();
  const checkedAt = new Date();
  const checkedLabel = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(checkedAt);
  return <div className={`page ${styles.page}`}><Header /><main className={styles.main}>
    <Link href="/momentum-watchlist" className={styles.breadcrumb}>← Momentum Watchlist</Link>
    <div className={styles.hero}><p className={styles.eyebrow}>Momentum Watchlist / Technical screen</p><h1 className={styles.title}>Momentum <span className={styles.accent}>Radar</span></h1><p className={styles.intro}>A transparent screen for price strength, trend alignment, breakout proximity, controlled 10-day range and relative strength. Stock-level signals will appear only after their underlying history is authenticated.</p></div>
    <section className={styles.status} aria-labelledby="radar-status"><p className={styles.eyebrow}>Source status / No public stock signals</p><h2 id="radar-status">{privateStatus.connected && privateStatus.fresh ? "Momentum data integration is connected privately. Public display is awaiting data-use approval." : "Momentum data integration is being validated."}</h2><p>{privateStatus.connected && privateStatus.fresh ? "The private Upstox research feed is not licensed for redistribution on this website. Stock-level values remain withheld until a separate display source is approved." : "The private daily and monthly OHLCV history has not passed the freshness and schema gate. The existing quote API supplies index and commodity snapshots with intraday series; it cannot authenticate these stock conditions."}</p><ul><li>Prices, returns, volume comparisons, relative strength, breakout status and pass/fail results are not publicly displayed.</li></ul></section>
    <section className={styles.section} aria-labelledby="integrity-title"><h2 id="integrity-title">Source &amp; freshness</h2><div className={styles.panelGrid}><div className={styles.panel}><h2>Source contract</h2><dl><dt>Stock source</dt><dd>{privateStatus.connected ? "Upstox private research feed" : "No validated private result"}</dd><dt>Benchmark</dt><dd>{privateStatus.connected ? "NIFTY 50 historical candles" : "Compatible daily history unavailable"}</dd><dt>Signal date</dt><dd>{privateStatus.connected && privateStatus.fresh ? privateStatus.latestTradingDate : "Unavailable"}</dd></dl></div><div className={styles.panel}><h2>Validation status</h2><dl><dt>Last checked</dt><dd><time dateTime={checkedAt.toISOString()}>{checkedLabel} IST</time> — integration availability only</dd><dt>Provider freshness</dt><dd>{privateStatus.connected ? (privateStatus.fresh ? "Private file current" : "Private file stale") : "Unavailable"}</dd><dt>Screen status</dt><dd>No public stocks displayed</dd></dl></div></div></section>
    <details className={styles.method}><summary>Methodology — exact reference conditions</summary><div className={styles.methodBody}><p>All nine cash-segment conditions below must pass. Private screening requires validated daily candles and 200 completed monthly closes as of one month ago.</p><ol>{conditions.map((condition) => <li key={condition}>{condition}</li>)}</ol><p>Private comparison uses 21-session and 63-session stock returns minus NIFTY 50 returns over matching sessions. Missing sessions, duplicate periods, non-finite or impossible OHLCV values, and stale or mismatched exchange dates fail closed.</p></div></details>
    <p className={styles.disclaimer}>Market intelligence screen — not investment advice.</p>
  </main><Footer /></div>;
}
