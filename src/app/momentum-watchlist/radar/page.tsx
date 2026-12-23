import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import styles from "../Momentum.module.css";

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

export default function MomentumRadarPage() {
  const checkedAt = new Date();
  const checkedLabel = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(checkedAt);
  return <div className={`page ${styles.page}`}><Header /><main className={styles.main}>
    <Link href="/momentum-watchlist" className={styles.breadcrumb}>← Momentum Watchlist</Link>
    <div className={styles.hero}><p className={styles.eyebrow}>Momentum Watchlist / Technical screen</p><h1 className={styles.title}>Momentum <span className={styles.accent}>Radar</span></h1><p className={styles.intro}>A transparent screen for price strength, trend alignment, breakout proximity, controlled 10-day range and relative strength. Stock-level signals will appear only after their underlying history is authenticated.</p></div>
    <section className={styles.status} aria-labelledby="radar-status"><p className={styles.eyebrow}>Source status / No live stock signals</p><h2 id="radar-status">Momentum data integration is being validated.</h2><p>No authenticated NSE/BSE or approved Peak &amp; Panic source currently supplies the stock-level daily and monthly OHLCV history needed for this screen. The existing quote API supplies index and commodity snapshots with intraday series; it cannot authenticate these stock conditions.</p><ul><li>Unavailable: stock identity and exchange, daily and monthly OHLCV observations, 200-period monthly history, 250-session high history and 20-session volume history.</li><li>Consequently, prices, returns, volume comparisons, relative strength, breakout status and pass/fail results are not displayed.</li></ul></section>
    <section className={styles.section} aria-labelledby="integrity-title"><h2 id="integrity-title">Source &amp; freshness</h2><div className={styles.panelGrid}><div className={styles.panel}><h2>Source contract</h2><dl><dt>Stock source</dt><dd>Not connected or authenticated</dd><dt>Benchmark</dt><dd>NIFTY 50 snapshot exists; compatible daily history is unavailable</dd><dt>Signal date</dt><dd>Unavailable without validated sessions</dd></dl></div><div className={styles.panel}><h2>Validation status</h2><dl><dt>Last checked</dt><dd><time dateTime={checkedAt.toISOString()}>{checkedLabel} IST</time> — integration availability only</dd><dt>Provider freshness</dt><dd>Unavailable; no stock provider request was made</dd><dt>Screen status</dt><dd>No stocks evaluated</dd></dl></div></div></section>
    <details className={styles.method}><summary>Methodology — exact reference conditions</summary><div className={styles.methodBody}><p>All nine cash-segment conditions below must pass. These are transcribed from the supplied reference; no screening calculations run until the required source history and unit definitions are validated.</p><ol>{conditions.map((condition) => <li key={condition}>{condition}</li>)}</ol><p>Additional display measures, once supported: 1-month and 3-month close-to-close return; current volume relative to its 20-day average; and stock return relative to NIFTY 50 over matching trading periods. Missing sessions, duplicate periods, non-finite or impossible OHLCV values, and stale or mismatched exchange dates must fail closed.</p></div></details>
    <p className={styles.disclaimer}>Market intelligence screen — not investment advice.</p>
  </main><Footer /></div>;
}
