import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import "./market-flows.css";

export const metadata: Metadata = {
  title: "Market Flows | Peak and Panic",
  description: "A source-led view of institutional participation in Indian markets.",
};

const sources = [
  {
    id: "fpi",
    name: "Foreign portfolio investors",
    frequency: "Daily cash-market trades",
    scope: "Combined NSE, BSE and MSEI cash-market activity",
    status: "Provisional",
    source: "NSE institutional investment data",
    href: "https://data.nseindia.com/institutional-investors",
    missing: "No validated, dated daily FPI trade observation is stored in this project.",
    note: "NSE's trade figures are provisional. Final FPI investment figures are a separate NSDL series and must not replace them silently.",
  },
  {
    id: "dii",
    name: "Domestic institutions",
    frequency: "Daily cash-market trades",
    scope: "Combined NSE, BSE and MSEI cash-market activity",
    status: "Provisional",
    source: "NSE institutional investment data",
    href: "https://data.nseindia.com/institutional-investors",
    missing: "No validated, dated daily DII trade observation is stored in this project.",
    note: "DII is an exchange trading category. It is not the same measure as mutual-fund subscriptions or redemptions.",
  },
  {
    id: "mf",
    name: "Mutual-fund industry",
    frequency: "Monthly subscriptions and redemptions",
    scope: "Industry fund flows by scheme category",
    status: "Published monthly",
    source: "AMFI November 2026 monthly note",
    href: "https://www.amfiindia.com/uploads/AMFI_Monthly_Note_Nov2026_de9a67eb76.pdf",
    missing: "Manually checked report snapshot. No automated AMFI feed or revision history is connected.",
    note: "Monthly fund inflows measure subscriptions less redemptions. They cannot be added to daily exchange DII trades.",
  },
] as const;

export default function MarketFlowsPage() {
  return <div className="page flows-page"><Header /><main>
    <section className="flows-hero"><div className="wrap flows-hero__inner">
      <div><p className="flows-kicker">INDIA MARKETS / RESEARCH DESK</p><h1>Market Flows</h1><p>Follow who is buying and selling Indian markets, with each figure tied to its reporting period and original source.</p></div>
      <Link href="/india-markets" className="flows-back">← India Markets</Link>
    </div></section>

    <section className="flows-main" aria-labelledby="flows-title"><div className="wrap">
      <div className="flows-heading"><div><p className="flows-kicker">INSTITUTIONAL PARTICIPATION</p><h2 id="flows-title">Verified flow desk</h2></div><p>Daily exchange trades and monthly fund flows use different definitions. Each remains separate.</p></div>
      <div className="flows-notice" role="status"><strong>Mixed coverage</strong><span>One AMFI monthly report is verified below. Daily exchange FPI and DII figures remain unavailable because no validated feed is connected.</span></div>
      <div className="flows-grid">{sources.map((item) => <article className="flows-card" key={item.id} aria-labelledby={`${item.id}-title`}>
        <div className="flows-card__top"><div><p className="flows-card__frequency">{item.frequency}</p><h3 id={`${item.id}-title`}>{item.name}</h3></div><span className="flows-card__badge">{item.id === "mf" ? "Verified report" : "Unavailable"}</span></div>
        <div className="flows-card__value" aria-label={item.id === "mf" ? "Net outflow 4,179 crore rupees" : "Net flow unavailable"}>{item.id === "mf" ? "−₹4,179 cr" : "—"} <span>{item.id === "mf" ? "Total industry net outflow" : "Net flow unavailable"}</span></div>
        <dl className="flows-card__facts"><div><dt>Latest verified period</dt><dd>{item.id === "mf" ? "November 2026" : "Unavailable"}</dd></div><div><dt>Direction / magnitude</dt><dd>{item.id === "mf" ? "Outflow · ₹4,179 cr" : "Unavailable"}</dd></div><div><dt>Source status</dt><dd>{item.id === "mf" ? "AMFI monthly report" : `${item.status} series · not ingested`}</dd></div><div><dt>Publication date</dt><dd>{item.id === "mf" ? "Not stated in report" : "Not verified"}</dd></div><div><dt>Last verified</dt><dd>{item.id === "mf" ? "22 Dec 2026" : "Not verified"}</dd></div><div><dt>Units</dt><dd>₹ crore when verified</dd></div></dl>
        {item.id === "mf" && <p className="flows-card__context">Equity-oriented schemes separately received <strong>₹6,929 cr net inflow</strong> in the same month. The industry total includes other scheme categories.</p>}
        <p className="flows-card__missing">{item.missing}</p>
        <details><summary>Definition and source</summary><p><strong>Scope:</strong> {item.scope}. {item.note}</p><a href={item.href} target="_blank" rel="noopener noreferrer">Open {item.source} ↗</a></details>
      </article>)}</div>
    </div></section>

    <section className="flows-method" aria-labelledby="method-title"><div className="wrap flows-method__inner"><div><p className="flows-kicker">HOW TO READ FLOWS</p><h2 id="method-title">Keep the periods distinct.</h2></div><div className="flows-method__copy"><p><strong>Daily</strong> exchange trades show net purchases or sales for a trading session. <strong>Monthly</strong> fund flows show subscriptions less redemptions over a calendar month. <strong>Cumulative</strong> totals cover a stated span and must never be treated as a single day.</p><p>Provisional exchange activity can change after custodian confirmation. Final FPI investment reports are available through <a href="https://www.fpi.nsdl.co.in/web/Reports/Latest.aspx" target="_blank" rel="noopener noreferrer">NSDL ↗</a>; they require their own verified series. Primary issuance and revised flow history are also unavailable here because no compatible official dataset is integrated.</p></div></div></section>
  </main><Footer /></div>;
}
