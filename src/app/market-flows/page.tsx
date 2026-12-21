import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import "./market-flows.css";

const report = "https://www.amfiindia.com/uploads/AMFI_Monthly_Note_Nov2026_de9a67eb76.pdf";

export const metadata: Metadata = {
  title: "Mutual Fund Flows | Peak and Panic",
  description: "Verified November 2026 mutual-fund flows from AMFI.",
};

export default function MarketFlowsPage() {
  return <div className="page flows-page"><Header /><main>
    <section className="flows-hero"><div className="wrap flows-hero__inner">
      <div><p className="flows-kicker">INDIA MARKETS / MUTUAL FUNDS</p><h1>Mutual Fund Flows</h1><p>What investors added to and withdrew from mutual-fund schemes in the latest report verified here.</p></div>
      <Link href="/india-markets" className="flows-back">← India Markets</Link>
    </div></section>
    <section className="flows-main" aria-labelledby="flows-title"><div className="wrap">
      <div className="flows-heading"><div><p className="flows-kicker">AMFI MONTHLY REPORT</p><h2 id="flows-title">November 2026 snapshot</h2></div><p>Net subscriptions less redemptions · ₹ crore</p></div>
      <div className="flows-grid">
        <article className="flows-card" aria-labelledby="total-title"><p className="flows-card__label">ALL MUTUAL-FUND SCHEMES</p><h3 id="total-title">Total industry flow</h3><p className="flows-card__value flows-card__value--out">−₹4,179 <span>crore</span></p><p className="flows-card__direction">Net outflow · November 2026</p><p className="flows-card__explain">Across all scheme categories, redemptions exceeded subscriptions.</p></article>
        <article className="flows-card" aria-labelledby="equity-title"><p className="flows-card__label">GROWTH / EQUITY-ORIENTED SCHEMES</p><h3 id="equity-title">Equity scheme flow</h3><p className="flows-card__value flows-card__value--in">+₹6,929 <span>crore</span></p><p className="flows-card__direction">Net inflow · November 2026</p><p className="flows-card__explain">Equity-oriented schemes received more subscriptions than redemptions, even as the industry total was negative.</p></article>
      </div>
      <div className="flows-source"><div><p className="flows-kicker">SOURCE & VERIFICATION</p><p><a href={report} target="_blank" rel="noopener noreferrer">AMFI monthly note · November 2026 ↗</a></p></div><dl><div><dt>Reporting period</dt><dd>November 2026</dd></div><div><dt>Publication date</dt><dd>Not stated in the report</dd></div><div><dt>Last verified</dt><dd>22 December 2026</dd></div><div><dt>Update method</dt><dd>Manual report verification</dd></div></dl></div>
    </div></section>
    <section className="flows-method" aria-labelledby="method-title"><div className="wrap flows-method__inner"><div><p className="flows-kicker">METHODOLOGY</p><h2 id="method-title">What these flows measure</h2></div><div className="flows-method__copy"><p>Both figures are monthly net subscriptions less redemptions in ₹ crore from the same AMFI report. The total covers all mutual-fund scheme categories; the equity figure covers growth/equity-oriented schemes within that total. They have different scopes and should not be added together.</p><p className="flows-method__note">Daily NSE FPI and DII observations will be added after a validated dated-data integration is available.</p></div></div></section>
  </main><Footer /></div>;
}
