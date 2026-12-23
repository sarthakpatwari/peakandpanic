import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import { flowHistory, latestFlow, twelveMonthSlots, type FlowObservation } from "@/lib/mutual-fund-flows";
import "./market-flows.css";

export const metadata: Metadata = {
  title: "Mutual Fund Flows | Peak and Panic",
  description: "Official AMFI monthly mutual-fund flow history, with source and verification details.",
};

const slots = twelveMonthSlots(flowHistory);
const completeHistory = slots.length === 12 && slots.every((slot) => slot.observation !== null);
const monthLabel = (month: string, short = false) => new Intl.DateTimeFormat("en-IN", { month: short ? "short" : "long", year: short ? "2-digit" : "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
const amount = (value: number) => `${value < 0 ? "−" : "+"}₹${Math.abs(value).toLocaleString("en-IN")}`;

function FlowChart({ keyName, title }: { keyName: "total" | "equity"; title: string }) {
  const values = slots.map((slot) => slot.observation?.[keyName] ?? null);
  if (!completeHistory) return <p className="flows-chart-unavailable">Chart unavailable until all 12 consecutive monthly observations are verified. Missing months remain visible in the table.</p>;
  const available = values.filter((value): value is number => value !== null);
  const low = Math.min(0, ...available); const high = Math.max(0, ...available);
  const span = high - low || 1;
  const y = (value: number) => 28 + (high - value) / span * 160;
  const zero = y(0);
  return <div className="flows-chart-scroll" tabIndex={0} aria-label={`${title} chart, scroll horizontally to inspect all months`}><svg viewBox="0 0 940 226" role="img" aria-label={`${title}, December 2025 through November 2026, INR crore`}>
    <line x1="38" x2="920" y1={zero} y2={zero} stroke="#7294a7" strokeWidth="1.5" />
    {slots.map((slot, index) => { const value = slot.observation?.[keyName] ?? 0; const x = 51 + index * 73; const top = Math.min(y(value), zero); const height = Math.max(2, Math.abs(y(value) - zero)); return <g key={slot.month}><title>{`${monthLabel(slot.month)}: ${amount(value)} crore`}</title><rect x={x} y={top} width="33" height={height} rx="3" fill={value >= 0 ? "#087675" : "#a13e53"} /><text x={x + 16} y="214" textAnchor="middle" fontSize="12" fill="#49677d">{monthLabel(slot.month, true)}</text></g>; })}
  </svg></div>;
}

function FlowCard({ kind, label, explanation }: { kind: "total" | "equity"; label: string; explanation: string }) {
  const value = latestFlow[kind];
  return <article className="flows-card" aria-labelledby={`${kind}-title`}><p className="flows-card__label">{kind === "total" ? "ALL MUTUAL-FUND SCHEMES" : "GROWTH / EQUITY-ORIENTED SCHEMES"}</p><h3 id={`${kind}-title`}>{label}</h3><p className={`flows-card__value flows-card__value--${value < 0 ? "out" : "in"}`}>{amount(value)} <span>crore</span></p><p className="flows-card__direction">Net {value < 0 ? "outflow" : "inflow"} · {monthLabel(latestFlow.month)}</p><p className="flows-card__explain">{explanation}</p></article>;
}

function HistoryRow({ month, observation }: { month: string; observation: FlowObservation | null }) {
  return <tr><th scope="row">{monthLabel(month)}</th><td>{observation ? `${amount(observation.total)} cr` : "Unavailable"}</td><td>{observation ? `${amount(observation.equity)} cr` : "Unavailable"}</td><td>{observation ? "Monthly" : "Missing month"}</td><td>{observation?.publicationDate ?? "Not stated"}</td><td>{observation?.verifiedAt ?? "—"}</td><td>{observation?.revisionStatus ?? "Unavailable"}</td><td>{observation ? <a href={observation.sourceUrl} target="_blank" rel="noopener noreferrer">AMFI report ↗</a> : "No compatible AMFI report verified"}</td></tr>;
}

export default function MarketFlowsPage() {
  return <div className="page flows-page"><Header /><main>
    <section className="flows-hero"><div className="wrap flows-hero__inner"><div><p className="flows-kicker">INDIA MARKETS / MUTUAL FUNDS</p><h1>Mutual Fund Flows</h1><p>Monthly subscriptions and redemptions, traced to official AMFI reports.</p></div><Link href="/india-markets" className="flows-back">← India Markets</Link></div></section>
    <section className="flows-main" aria-labelledby="flows-title"><div className="wrap"><div className="flows-heading"><div><p className="flows-kicker">AMFI MONTHLY REPORTS</p><h2 id="flows-title">{monthLabel(latestFlow.month)} snapshot</h2></div><p>Monthly net flows · ₹ crore</p></div><div className="flows-grid"><FlowCard kind="total" label="Total industry flow" explanation="Across all scheme categories, redemptions exceeded subscriptions." /><FlowCard kind="equity" label="Equity scheme flow" explanation="Equity-oriented schemes received more subscriptions than redemptions." /></div>
      <div className="flows-source"><div><p className="flows-kicker">SOURCE & VERIFICATION</p><p><a href={latestFlow.sourceUrl} target="_blank" rel="noopener noreferrer">AMFI monthly note · {monthLabel(latestFlow.month)} ↗</a></p></div><dl><div><dt>Reporting period</dt><dd>{monthLabel(latestFlow.month)}</dd></div><div><dt>Publication date</dt><dd>{latestFlow.publicationDate ?? "Not stated in report"}</dd></div><div><dt>Last verified</dt><dd>{latestFlow.verifiedAt}</dd></div><div><dt>Revision status</dt><dd>{latestFlow.revisionStatus}</dd></div><div><dt>Update method</dt><dd>Manual report verification</dd></div></dl></div>
    </div></section>
    <section className="flows-history" aria-labelledby="history-title"><div className="wrap"><div className="flows-heading"><div><p className="flows-kicker">MONTHLY HISTORY</p><h2 id="history-title">{completeHistory ? "12-month trend" : "Available monthly history"}</h2></div><p>{flowHistory.length} verified monthly observations · December 2025–November 2026</p></div><div className="flows-charts"><div><h3>Total industry net flow</h3><FlowChart keyName="total" title="Total industry net flow" /></div><div><h3>Equity-oriented scheme net flow</h3><FlowChart keyName="equity" title="Equity-oriented scheme net flow" /></div></div><div className="flows-table-wrap"><table><caption>AMFI monthly net flows, INR crore. Each row links to the report containing both observations.</caption><thead><tr><th scope="col">Reporting month</th><th scope="col">Total flow</th><th scope="col">Equity flow</th><th scope="col">Frequency</th><th scope="col">Published</th><th scope="col">Verified</th><th scope="col">Revision</th><th scope="col">Source</th></tr></thead><tbody>{slots.map((slot) => <HistoryRow key={slot.month} {...slot} />)}</tbody></table></div></div></section>
    <section className="flows-method" aria-labelledby="method-title"><div className="wrap flows-method__inner"><div><p className="flows-kicker">METHODOLOGY</p><h2 id="method-title">What these flows measure</h2></div><div className="flows-method__copy"><p>Both series are monthly net subscriptions less redemptions in ₹ crore. The industry total covers all mutual-fund scheme categories; equity-oriented schemes are a subset. The figures should not be added together. Financial-year-to-date totals are a different frequency and are not shown here.</p><p>The two AMFI monthly notes supply compatible monthly observations for December 2025–November 2026. Publication dates and revision classifications are not stated in the cited notes. This history is verified manually; no updater or scheduled workflow is connected.</p><p className="flows-method__note">Daily NSE FPI and DII observations will be added after a validated dated-data integration is available.</p></div></div></section>
  </main><Footer /></div>;
}
