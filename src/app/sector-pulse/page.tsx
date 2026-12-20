import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import ExternalLinkIcon from "@/components/common/ExternalLinkIcon";
import { SectorJumpMenu } from "@/components/common/SectorJumpMenu";
import { displayDate, displayTimestamp } from "@/lib/display-date";
import sectorData from "../../../sector-data.json";
import autoData from "../../../auto-sector-data.json";
import infrastructureData from "../../../infrastructure-sector-data.json";
import travelData from "../../../travel-sector-data.json";
import itData from "../../../it-sector-data.json";
import fiscalData from "../../../fiscal-data.json";
import metalsData from "../../../metals-sector-data.json";
import realEstateData from "../../../real-estate-sector-data.json";
import pharmaData from "../../../pharma-sector-data.json";

export const metadata: Metadata = {
  title: "Sector Pulse | Peak and Panic",
  description: "Validated official indicators shaping India’s major economic sectors.",
};

type HistoryPoint = { value: number; reportingPeriod: string; publicationDate: string; sourceUrl: string };
type Indicator = {
  name: string; unit: string; frequency: string; comparisonBasis: string; classification: string; sourceName: string;
  current: HistoryPoint & { verifiedAt: string }; history: HistoryPoint[];
};

type AutoPoint = {
  reportingPeriod: string;
  available?: boolean;
  status?: string;
  registrations: number | null;
  momChange?: number;
  yoyChange?: number;
  publicationDate?: string;
  sourceUrl?: string;
};

type AutoCategory = {
  name: string;
  unit: string;
  classification: string;
  current: AutoPoint;
  previousMonthComparable: AutoPoint;
  previousYearComparable: AutoPoint;
  momChange: number;
  yoyChange: number;
  history: AutoPoint[];
};

type InfrastructurePoint = { reportingPeriod: string; value: number | null; indexValue?: number | null; unit: string; status: string; publicationDate: string | null; sourceUrl: string | null };
type InfrastructureIndicator = {
  id: string; label: string; value: number | null; unit: string | null; reportingPeriod: string | null; observationStatus: string;
  publicationDate: string | null; verifiedAt: string | null; dataStatus: "current" | "last-known-good" | "unavailable"; statusDisclosure: string | null; sourceName: string; sourceUrl: string; methodology: string;
  calculation: null | { unroundedValue: number; displayRoundedValue: number; unit?: string }; history: InfrastructurePoint[];
};

type TravelPoint = { reportingPeriod: string; value: number | null; unit: string; status: string; publicationDate: string | null; sourceUrl: string | null };
type TravelIndicator = {
  id: string; title: string; value: number | null; unit: string | null; reportingPeriod: string | null; frequency: string; scope: string | null;
  momChange: number | null; yoyChange: number | null; publicationDate: string | null; verifiedAt: string | null; revisionStatus: string | null;
  sourceName: string; sourceUrl: string; history: TravelPoint[]; availabilityStatus: "current" | "last-known-good" | "unavailable"; statusDisclosure: string | null;
};
type ItPoint = { reportingPeriod: string; value: number | null; status: string; publicationDate: string | null; sourceUrl: string | null };
type ItIndicator = { id:string; title:string; value:number|null; displayUnit:string|null; reportingPeriod:string|null; frequency:string; scope:string|null; calculatedChange:number|null; changeType:string|null; publicationDate:string|null; verifiedAt:string|null; revisionStatus:string|null; sourceName:string; sourceUrl:string; history:ItPoint[]; availabilityStatus:"current"|"last-known-good"|"unavailable"; statusDisclosure:string|null };
type FiscalContextItem = {
  indicatorId: string; indicatorLabel: string; referencePeriod: string; value: number; unit: string;
  estimateClass: string; verifiedAt: string; source: { agency: string; sourceUrl: string; publicationDate: string };
};
type MetalsPoint = { reportingPeriod:string; value:number; status:string };
type MetalsIndicator = { id:string; label:string; value:number|null; unit:string|null; reportingPeriod:string|null; comparisonPeriod:string|null; change:number|null; changeType:string|null; frequency:string; coverage:string|null; revisionStatus:string|null; publicationDate:string|null; sourceUpdatedAt:string|null; verifiedAt:string|null; sourceName:string; sourceUrl:string; dataStatus:"current"|"last-known-good"|"unavailable"; statusDisclosure:string|null; history:MetalsPoint[] };

const autoCategoryOrder = ["passengerVehicles", "twoWheelers", "threeWheelers", "commercialVehicles", "tractors"] as const;

const drivers = [
  { name: "Credit", description: "Funding availability and system liquidity.", sectors: "Banking · Real estate · Consumer" },
  { name: "Demand", description: "Household and business activity across the economy.", sectors: "Auto · Travel · Consumer · Healthcare" },
  { name: "Investment", description: "Capacity creation and public capital expenditure.", sectors: "Infrastructure · Metals · Energy" },
  { name: "Input costs", description: "Energy, commodities and financing pressure.", sectors: "Energy · Metals · Auto · Consumer" },
  { name: "External cycle", description: "Exports, currency and overseas demand.", sectors: "IT · Pharma · Metals" },
];

function formatIndianNumber(value: number, maximumFractionDigits = 2) {
  const fixed = value.toFixed(maximumFractionDigits);
  const [rawInteger, rawFraction] = fixed.split(".");
  const fraction = rawFraction?.replace(/0+$/, "");
  const negative = rawInteger.startsWith("-");
  const integer = negative ? rawInteger.slice(1) : rawInteger;
  const tail = integer.slice(-3);
  const head = integer.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const formattedInteger = `${head ? `${head},` : ""}${tail}`;
  return `${negative ? "-" : ""}${formattedInteger}${fraction ? `.${fraction}` : ""}`;
}

function formatValue(indicator: Indicator) {
  const value = indicator.current.value;
  if (!Number.isFinite(value)) return "Unavailable";
  if (indicator.unit === "percent") return `${value.toFixed(1)}%`;
  return `${value < 0 ? "−" : ""}INR ${formatIndianNumber(Math.abs(value))} crore`;
}

function MiniTrend({ indicator }: { indicator: Indicator }) {
  const points = indicator.history.filter((item) => Number.isFinite(item.value));
  if (points.length < 2) return <p className="sector-trend-unavailable">Trend unavailable — fewer than two compatible observations.</p>;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const line = points.map((point, index) => `${index / (points.length - 1) * 100},${38 - ((point.value - min) / span) * 32}`).join(" ");
  const id = `trend-${indicator.name.replace(/\W/g, "-")}`;
  const descriptionId = `${id}-description`;
  return (
    <div className="sector-mini-trend">
      <svg viewBox="0 0 100 44" role="img" aria-label={`${indicator.name} official history`} aria-describedby={descriptionId} preserveAspectRatio="none">
        <desc id={descriptionId}>{points.length} compatible RBI observations from {displayDate(points[0].reportingPeriod)} to {displayDate(points.at(-1)?.reportingPeriod)}.</desc>
        <polyline points={line} vectorEffect="non-scaling-stroke" />
      </svg>
      <span>{displayDate(points[0].reportingPeriod)}</span>
      <span>{displayDate(points.at(-1)?.reportingPeriod)}</span>
    </div>
  );
}

function formatMonth(period: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return "Unavailable";
  const month = Number(match[2]);
  if (month < 1 || month > 12) return "Unavailable";
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month - 1]} ${match[1]}`;
}

function changeDirection(value: number) {
  if (value > 0) return "positive";
  if (value < 0) return "negative";
  return "neutral";
}

function formatChange(value: number) {
  if (!Number.isFinite(value)) return "Unavailable";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function AutoTrend({ category }: { category: AutoCategory }) {
  const points = category.history.filter((point) => point.available !== false && Number.isFinite(point.registrations));
  if (points.length < 2) return <p className="sector-trend-unavailable">Trend unavailable — fewer than two compatible observations.</p>;
  const values = points.map((point) => point.registrations as number);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const coordinates = category.history.map((point, index) => point.available === false || !Number.isFinite(point.registrations) ? null : {
    point,
    x: index / (category.history.length - 1) * 100,
    y: 38 - (((point.registrations as number) - min) / span) * 32,
  });
  const segments: Array<Array<{ x: number; y: number }>> = [];
  let segment: Array<{ x: number; y: number }> = [];
  for (const coordinate of coordinates) {
    if (coordinate) segment.push(coordinate);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  const descriptionId = `auto-${category.name.replace(/\W/g, "-")}-description`;
  const complete = category.history.length === 12 && category.history.every((point) => point.available === true);
  return (
    <div className="sector-mini-trend auto-mini-trend">
      <p className="auto-trend-label">{complete ? "12-month trend" : "Available monthly history"}</p>
      <svg viewBox="0 0 100 44" role="img" aria-label={`${category.name} official FADA retail history`} aria-describedby={descriptionId} preserveAspectRatio="none">
        <desc id={descriptionId}>{points.length} available observations across the calendar span from {formatMonth(category.history[0].reportingPeriod)} to {formatMonth(category.history.at(-1)?.reportingPeriod ?? "")}. Gaps are not connected.</desc>
        {segments.map((line, index) => line.length > 1
          ? <polyline key={index} points={line.map((coordinate) => `${coordinate.x},${coordinate.y}`).join(" ")} vectorEffect="non-scaling-stroke" />
          : <circle key={index} cx={line[0].x} cy={line[0].y} r="1.4" vectorEffect="non-scaling-stroke" />)}
      </svg>
      <span>{formatMonth(category.history[0].reportingPeriod)}</span>
      <span>{formatMonth(category.history.at(-1)?.reportingPeriod ?? "")}</span>
    </div>
  );
}

function ConsumerTractorCard({ category }: { category: AutoCategory }) {
  return <article className="sector-metric-card auto-metric-card consumer-tractor-card">
    <div className="sector-metric-heading"><h3>Tractor retail registrations</h3><span>Official</span></div>
    <p className="sector-metric-value">{formatIndianNumber(category.current.registrations as number, 0)}</p>
    <div className="auto-change-grid">
      <p className={`auto-change auto-change--${changeDirection(category.momChange)}`}><span>MoM</span><strong>{formatChange(category.momChange)}</strong></p>
      <p className={`auto-change auto-change--${changeDirection(category.yoyChange)}`}><span>YoY</span><strong>{formatChange(category.yoyChange)}</strong></p>
    </div>
    <p className="sector-metric-period">{formatMonth(category.current.reportingPeriod)} · VAHAN retail registrations</p>
    <AutoTrend category={category} />
    <div className="sector-metric-source">
      <a className="source-link" href={autoData.sourceUrl} target="_blank" rel="noopener noreferrer">FADA source <ExternalLinkIcon /></a>
      <span>Published {displayDate(autoData.publicationDate)}</span>
      <span>Verified {displayTimestamp(autoData.verifiedAt)}</span>
    </div>
  </article>;
}

function InfrastructureTrend({ indicator }: { indicator: InfrastructureIndicator }) {
  const points = indicator.history.filter((point): point is InfrastructurePoint & { value: number } => typeof point.value === "number" && Number.isFinite(point.value));
  if (points.length < 2) return <p className="sector-trend-unavailable">Trend unavailable — fewer than two compatible observations.</p>;
  const values=points.map(point=>point.value),min=Math.min(...values),span=Math.max(...values)-min||1;
  const coordinates=indicator.history.map((point,index)=>typeof point.value === "number"&&Number.isFinite(point.value)?{x:index/(indicator.history.length-1)*100,y:38-((point.value-min)/span)*32}:null);
  const segments:Array<Array<{x:number;y:number}>>=[];let segment:Array<{x:number;y:number}>=[];
  coordinates.forEach(point=>{if(point)segment.push(point);else if(segment.length){segments.push(segment);segment=[];}});if(segment.length)segments.push(segment);
  const descriptionId=`infra-${indicator.id}-description`,complete=indicator.history.length===12&&indicator.history.every(point=>Number.isFinite(point.value));
  return <div className="sector-mini-trend infra-mini-trend">
    <p className="auto-trend-label">{complete?"12-month trend":"Available monthly history"}</p>
    <svg viewBox="0 0 100 44" role="img" aria-label={`${indicator.label} official history`} aria-describedby={descriptionId} preserveAspectRatio="none">
      <desc id={descriptionId}>{points.length} compatible monthly observations from {formatMonth(points[0].reportingPeriod)} to {formatMonth(points.at(-1)?.reportingPeriod??"")}. Gaps are not connected.</desc>
      {segments.map((line,index)=>line.length>1?<polyline key={index} points={line.map(point=>`${point.x},${point.y}`).join(" ")} vectorEffect="non-scaling-stroke"/>:<circle key={index} cx={line[0].x} cy={line[0].y} r="1.4"/>)}
    </svg><span>{formatMonth(points[0].reportingPeriod)}</span><span>{formatMonth(points.at(-1)?.reportingPeriod??"")}</span>
  </div>;
}

function InfrastructureCard({ indicator }: { indicator: InfrastructureIndicator }) {
  const available=indicator.observationStatus!=="unavailable"&&indicator.value!==null,isCapex=indicator.id==="unionCapitalExpenditure",budgetUtilization=indicator.calculation?.displayRoundedValue;
  return <article className={`sector-metric-card infra-metric-card${available?"":" infra-metric-card--unavailable"}${isCapex?" infra-metric-card--capex":""}`}>
    <div className="sector-metric-heading"><h3>{indicator.label}</h3><span>{available?(indicator.dataStatus==="last-known-good"?"Last validated":isCapex?"Provisional actual":"Official"):"Unavailable"}</span></div>
    <p className={`sector-metric-value${available?"":" auto-unavailable-value"}`}>{available?(isCapex?`INR ${formatIndianNumber(indicator.value as number,0)} crore`:`${formatIndianNumber(indicator.value as number,1)}%`):"Unavailable"}</p>
    <p className="sector-metric-period">{available?(isCapex?`${indicator.reportingPeriod} · Cumulative`:`${formatMonth(indicator.reportingPeriod??"")} · YoY index growth`):"No authenticated compatible observation"}</p>
    {available&&isCapex&&typeof budgetUtilization==="number"?<div className="infra-budget"><span>Full-year Budget Estimate used</span><strong>{formatIndianNumber(budgetUtilization,1)}%</strong></div>:available&&isCapex?<p className="sector-trend-unavailable">Budget utilisation unavailable.</p>:available?<InfrastructureTrend indicator={indicator}/>:<p className="sector-trend-unavailable">{indicator.methodology}</p>}
    {indicator.dataStatus==="last-known-good"?<p className="infra-status-note">{indicator.statusDisclosure}</p>:null}
    <div className="sector-metric-source"><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">Official source <ExternalLinkIcon/></a>{indicator.publicationDate?<span>Published {displayDate(indicator.publicationDate)}</span>:<span>Publication unavailable</span>}{indicator.verifiedAt?<span>Verified {displayTimestamp(indicator.verifiedAt)}</span>:null}</div>
  </article>;
}

function TravelTrend({ indicator }: { indicator: TravelIndicator }) {
  const values=indicator.history.filter((point): point is TravelPoint & {value:number}=>typeof point.value==="number"&&Number.isFinite(point.value));
  if(values.length<2)return <p className="sector-trend-unavailable">Trend unavailable — fewer than two compatible observations.</p>;
  const min=Math.min(...values.map(point=>point.value)),span=Math.max(...values.map(point=>point.value))-min||1;
  const coordinates=indicator.history.map((point,index)=>typeof point.value==="number"?{x:index/(indicator.history.length-1)*100,y:38-((point.value-min)/span)*32}:null),segments:Array<Array<{x:number;y:number}>>=[];let segment:Array<{x:number;y:number}>=[];
  coordinates.forEach(point=>{if(point)segment.push(point);else if(segment.length){segments.push(segment);segment=[];}});if(segment.length)segments.push(segment);
  const descriptionId=`travel-${indicator.id}-description`,complete=indicator.history.length===12&&indicator.history.every(point=>typeof point.value==="number");
  return <div className="sector-mini-trend travel-mini-trend"><p className="auto-trend-label">{complete?"12-month trend":"Available monthly history"}</p><svg viewBox="0 0 100 44" role="img" aria-label={`${indicator.title} official monthly history`} aria-describedby={descriptionId} preserveAspectRatio="none"><desc id={descriptionId}>{values.length} compatible monthly observations from {formatMonth(indicator.history[0].reportingPeriod)} to {formatMonth(indicator.history.at(-1)?.reportingPeriod??"")}. Missing months are not connected.</desc>{segments.map((line,index)=>line.length>1?<polyline key={index} points={line.map(point=>`${point.x},${point.y}`).join(" ")} vectorEffect="non-scaling-stroke"/>:<circle key={index} cx={line[0].x} cy={line[0].y} r="1.4"/>)}</svg><span>{formatMonth(indicator.history[0].reportingPeriod)}</span><span>{formatMonth(indicator.history.at(-1)?.reportingPeriod??"")}</span></div>;
}

function TravelCard({indicator}:{indicator:TravelIndicator}) {
  const available=indicator.availabilityStatus!=="unavailable"&&typeof indicator.value==="number";
  return <article className={`sector-metric-card travel-metric-card${available?"":" travel-metric-card--unavailable"}`}><div className="sector-metric-heading"><h3>{indicator.title}</h3><span>{available?(indicator.availabilityStatus==="last-known-good"?"Last validated":"Provisional"):"Unavailable"}</span></div><p className={`sector-metric-value${available?"":" auto-unavailable-value"}`}>{available?`${formatIndianNumber(indicator.value as number,0)} TMT`:"Unavailable"}</p><p className="sector-metric-period">{available?`${formatMonth(indicator.reportingPeriod??"")} · Monthly domestic demand`:"No authenticated compatible observation"}</p>{available?<div className="auto-change-grid"><p className={`auto-change auto-change--${changeDirection(indicator.momChange??0)}`}><span>MoM</span><strong>{formatChange(indicator.momChange as number)}</strong></p><p className={`auto-change auto-change--${changeDirection(indicator.yoyChange??0)}`}><span>YoY</span><strong>{formatChange(indicator.yoyChange as number)}</strong></p></div>:null}{available?<TravelTrend indicator={indicator}/>:<p className="sector-trend-unavailable">{indicator.statusDisclosure}</p>}{indicator.availabilityStatus==="last-known-good"?<p className="infra-status-note">{indicator.statusDisclosure}</p>:null}<div className="sector-metric-source"><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">{indicator.sourceName} <ExternalLinkIcon/></a>{indicator.publicationDate?<span>Published {displayDate(indicator.publicationDate)}</span>:<span>Publication unavailable</span>}{indicator.verifiedAt?<span>Verified {displayTimestamp(indicator.verifiedAt)}</span>:null}</div></article>;
}

function formatItPeriod(period:string){if(/^\d{4}-\d{2}$/.test(period))return formatMonth(period);const quarter=/^(\d{4})-Q([1-4])$/.exec(period);if(quarter)return `Q${quarter[2]} ${quarter[1]}`;return period;}
function ItTrend({indicator}:{indicator:ItIndicator}){const available=indicator.history.filter((point):point is ItPoint&{value:number}=>typeof point.value==="number"&&Number.isFinite(point.value));if(available.length<2)return <p className="sector-trend-unavailable">Trend unavailable — fewer than two compatible observations.</p>;const values=available.map(point=>point.value),min=Math.min(...values),span=Math.max(...values)-min||1,coordinates=indicator.history.map((point,index)=>typeof point.value==="number"?{x:index/(indicator.history.length-1)*100,y:38-((point.value-min)/span)*32}:null),segments:Array<Array<{x:number;y:number}>>=[];let segment:Array<{x:number;y:number}>=[];coordinates.forEach(point=>{if(point)segment.push(point);else if(segment.length){segments.push(segment);segment=[]}});if(segment.length)segments.push(segment);const descriptionId=`it-${indicator.id}-description`;return <div className="sector-mini-trend it-mini-trend"><p className="auto-trend-label">{indicator.frequency} history</p><svg viewBox="0 0 100 44" role="img" aria-label={`${indicator.title} official ${indicator.frequency} history`} aria-describedby={descriptionId} preserveAspectRatio="none"><desc id={descriptionId}>{available.length} compatible {indicator.frequency} observations from {formatItPeriod(indicator.history[0].reportingPeriod)} to {formatItPeriod(indicator.history.at(-1)?.reportingPeriod??"")}. Missing observations are not connected.</desc>{segments.map((line,index)=>line.length>1?<polyline key={index} points={line.map(point=>`${point.x},${point.y}`).join(" ")} vectorEffect="non-scaling-stroke"/>:<circle key={index} cx={line[0].x} cy={line[0].y} r="1.4"/>)}</svg><span>{formatItPeriod(indicator.history[0].reportingPeriod)}</span><span>{formatItPeriod(indicator.history.at(-1)?.reportingPeriod??"")}</span></div>}
function ItCard({indicator}:{indicator:ItIndicator}){const available=indicator.availabilityStatus!=="unavailable"&&typeof indicator.value==="number";const value=available?(indicator.id==="computerServicesExports"?`INR ${formatIndianNumber(indicator.value as number,0)} crore`:indicator.id==="broadbandSubscribers"?`${formatIndianNumber(indicator.value as number,2)} million`:indicator.id==="wirelessDataUsage"?`${formatIndianNumber(indicator.value as number,0)} PB`:`${formatIndianNumber(indicator.value as number,2)} GB`):"Unavailable";return <article className={`sector-metric-card it-metric-card${available?"":" it-metric-card--unavailable"}`}><div className="sector-metric-heading"><h3>{indicator.title}</h3><span>{indicator.frequency}</span></div><p className={`sector-metric-value${available?"":" auto-unavailable-value"}`}>{value}</p><p className="sector-metric-period">{available?`${formatItPeriod(indicator.reportingPeriod??"")} · ${indicator.changeType}`:"No authenticated compatible observation"}</p>{available?<p className={`it-change auto-change--${changeDirection(indicator.calculatedChange??0)}`}><span>{indicator.changeType}</span><strong>{formatChange(indicator.calculatedChange as number)}</strong></p>:null}{available?<ItTrend indicator={indicator}/>:<p className="sector-trend-unavailable">{indicator.statusDisclosure}</p>}{indicator.availabilityStatus==="last-known-good"?<p className="infra-status-note">{indicator.statusDisclosure}</p>:null}<div className="sector-metric-source"><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">{indicator.sourceName} <ExternalLinkIcon/></a>{indicator.publicationDate?<span>Published {displayDate(indicator.publicationDate)}</span>:<span>Publication unavailable</span>}{indicator.verifiedAt?<span>Verified {displayTimestamp(indicator.verifiedAt)}</span>:null}</div></article>}

function FiscalContextCard({ item }: { item: FiscalContextItem }) {
  return <article className="sector-metric-card fiscal-context-card">
    <div className="sector-metric-heading"><h3>{item.indicatorLabel}</h3><span>Provisional actual</span></div>
    <p className="sector-metric-value">INR {formatIndianNumber(item.value, 0)} crore</p>
    <p className="sector-metric-period">{item.referencePeriod} · Cumulative year to date</p>
    <div className="sector-metric-source">
      <a className="source-link" href={item.source.sourceUrl} target="_blank" rel="noopener noreferrer">CGA source <ExternalLinkIcon /></a>
      <span>Published {displayDate(item.source.publicationDate)}</span>
      <span>Verified {displayTimestamp(item.verifiedAt)}</span>
    </div>
  </article>;
}

function MetalsCard({ indicator }: { indicator: MetalsIndicator }) {
  const available=indicator.dataStatus!=="unavailable"&&typeof indicator.value==="number";
  return <article className={`sector-metric-card metals-metric-card${available?"":" metals-metric-card--unavailable"}`}>
    <div className="sector-metric-heading"><h3>{indicator.label}</h3><span>{available?(indicator.dataStatus==="last-known-good"?"Last validated":"Provisional"):"Unavailable"}</span></div>
    <p className={`sector-metric-value${available?"":" auto-unavailable-value"}`}>{available?`${formatIndianNumber(indicator.value as number,3)} Mt`:"Unavailable"}</p>
    <p className="sector-metric-period">{available?`${formatMonth(indicator.reportingPeriod??"")} · ${indicator.coverage==="financial-year-to-date"?"Apr–Sep cumulative":"Monthly"}`:"No authenticated compatible observation"}</p>
    {available?<p className={`it-change auto-change--${changeDirection(indicator.change??0)}`}><span>{indicator.changeType}</span><strong>{formatChange(indicator.change as number)}</strong></p>:null}
    {available?<div className="metals-comparables" aria-label={`${indicator.label} official comparison observations`}>{indicator.history.map((point)=><p key={`${indicator.id}-${point.reportingPeriod}`}><span>{formatMonth(point.reportingPeriod)}</span><strong>{formatIndianNumber(point.value,3)} Mt</strong><small>{point.status.replaceAll("-"," ")}</small></p>)}</div>:<p className="sector-trend-unavailable">{indicator.statusDisclosure}</p>}
    <div className="sector-metric-source"><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">Ministry of Steel source <ExternalLinkIcon/></a>{indicator.publicationDate?<span>Published {displayDate(indicator.publicationDate)}</span>:indicator.sourceUpdatedAt?<span>Official file updated {displayDate(indicator.sourceUpdatedAt)}</span>:<span>Publication date unavailable</span>}{indicator.verifiedAt?<span>Verified {displayTimestamp(indicator.verifiedAt)}</span>:null}</div>
  </article>;
}

function RealEstateCard() {
  const item=realEstateData.indicator;
  return <article className="sector-metric-card real-estate-card"><div className="sector-metric-heading"><h3>{item.label}</h3><span>Official RBI reading</span></div><p className="sector-metric-value">{formatIndianNumber(item.value,2)}</p><p className="sector-metric-period">{item.reportingPeriod} · {item.unit}</p><div className="auto-change-grid"><p className={`auto-change auto-change--${changeDirection(item.qoqChange)}`}><span>QoQ</span><strong>{formatChange(item.qoqChange)}</strong></p><p className={`auto-change auto-change--${changeDirection(item.yoyChange)}`}><span>YoY</span><strong>{formatChange(item.yoyChange)}</strong></p></div><p className="sector-trend-unavailable">Trend pending — full-precision RBI DBIE history is not yet integrated. Rounded changes are not used to reconstruct prior index levels.</p><div className="sector-metric-source"><a className="source-link" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">RBI HPI release <ExternalLinkIcon/></a><span>Published {displayDate(item.publicationDate)}</span><span>Verified {displayTimestamp(item.verifiedAt)}</span></div></article>;
}

function PharmaExportCard() {
  const item=pharmaData.indicator;
  return <article className="sector-metric-card pharma-export-card"><div className="sector-metric-heading"><h3>{item.label}</h3><span>Quick estimate</span></div><p className="sector-metric-value">US${formatIndianNumber(item.value,2)} mn</p><p className="sector-metric-period">{formatMonth(item.reportingPeriod)} · monthly merchandise exports</p><div className="auto-change-grid"><p className={`auto-change auto-change--${changeDirection(item.yoyChange)}`}><span>Monthly YoY</span><strong>{formatChange(item.yoyChange)}</strong></p><p className={`auto-change auto-change--${changeDirection(item.cumulativeYoYChange)}`}><span>Cumulative YoY</span><strong>{formatChange(item.cumulativeYoYChange)}</strong></p></div><div className="pharma-cumulative"><span>{item.cumulativeCoverage}</span><strong>US${formatIndianNumber(item.cumulativeValue,2)} mn</strong></div><div className="sector-metric-source"><a className="source-link" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Commerce Ministry source <ExternalLinkIcon/></a><span>Published {displayDate(item.publicationDate)}</span><span>Verified {displayTimestamp(item.verifiedAt)}</span></div></article>;
}

export default function SectorPulsePage() {
  const sectors = sectorData.sectors;
  const indicatorCount = sectors.reduce((total, sector) => total + sector.indicators.length, 0);
  const banking = sectorData.liveSectors?.["banking-credit-liquidity"];
  const indicators = banking?.indicators as Record<string, Indicator> | undefined;
  const liveIndicators = indicators ? Object.values(indicators) : [];
  const observationCount = liveIndicators.reduce((total, indicator) => total + indicator.history.length, 0);
  const automobileCategories = autoData.status === "live"
    ? autoCategoryOrder.map((key) => autoData.categories[key] as unknown as AutoCategory)
    : [];
  const automobileHistoryCount = automobileCategories.reduce((total, category) => total + category.history.length, 0);
  const tractorCategory = autoData.status === "live" ? autoData.categories.tractors as unknown as AutoCategory : null;
  const infrastructureIndicators=Object.values(infrastructureData.indicators) as unknown as InfrastructureIndicator[];
  const infrastructureOrder=["unionCapitalExpenditure","iipCapitalGoods","iipInfrastructureConstructionGoods","eightCoreIndustries","steelProduction","cementProduction","electricityActivity"];
  const orderedInfrastructure=infrastructureOrder.map(id=>infrastructureIndicators.find(item=>item.id===id)).filter(Boolean) as InfrastructureIndicator[];
  const infrastructureHistoryCount=orderedInfrastructure.reduce((total,item)=>total+item.history.length,0);
  const travelOrder=["petrolDemand","dieselDemand","aviationTurbineFuelDemand","domesticAirPassengers","railwayFreightLoading","majorPortCargo","railwayPassengerTraffic"];
  const orderedTravel=travelOrder.map(id=>(travelData.indicators as Record<string, unknown>)[id] as TravelIndicator).filter(Boolean);
  const travelHistoryCount=orderedTravel.reduce((total,item)=>total+item.history.length,0);
  const energyDemandIndicators = orderedTravel.filter((item) => ["petrolDemand", "dieselDemand"].includes(item.id));
  const itOrder=["computerServicesExports","broadbandSubscribers","wirelessDataUsage","wirelessDataPerSubscriber","upiVolume","upiValue","companyOperatingMetrics"];
  const orderedIt=itOrder.map(id=>(itData.indicators as Record<string,unknown>)[id] as ItIndicator).filter(Boolean);
  const itHistoryCount=orderedIt.reduce((total,item)=>total+item.history.length,0);
  const fiscalActuals = fiscalData.monthly.actuals as unknown as Record<string, FiscalContextItem>;
  const fiscalOrder = ["fiscalDeficit", "capitalExpenditure", "revenueReceipts", "netTaxRevenueToCentre", "revenueExpenditure", "totalExpenditure"];
  const fiscalContextItems = fiscalOrder.map((id) => fiscalActuals[id]).filter(Boolean);
  const fiscalBudgetUse = fiscalData.calculations.fiscalDeficitPercentOfBudgetEstimate.displayedResult;
  const metalsOrder=["crudeSteelProduction","finishedSteelConsumption","finishedSteelExports","finishedSteelImports"];
  const orderedMetals=metalsOrder.map((id)=>(metalsData.indicators as Record<string,unknown>)[id] as MetalsIndicator).filter(Boolean);
  const sectorCoverage: Record<string, string> = {
    "banking-credit-liquidity": liveIndicators.length ? "Live" : "Unavailable",
    automobiles: automobileCategories.length ? "Live" : "Unavailable",
    "infrastructure-capex": orderedInfrastructure.some((item) => item.dataStatus !== "unavailable") ? "Partial" : "Unavailable",
    "travel-transportation": orderedTravel.some((item) => item.availabilityStatus !== "unavailable") ? "Partial" : "Unavailable",
    "it-technology": orderedIt.some((item) => item.availabilityStatus !== "unavailable") ? "Partial" : "Unavailable",
    "government-fiscal-context": fiscalContextItems.length ? "Partial" : "Unavailable",
    energy: energyDemandIndicators.some((item) => item.availabilityStatus !== "unavailable") ? "Partial" : "Unavailable",
    "consumer-fmcg": tractorCategory ? "Partial" : "Unavailable",
    "metals-mining": orderedMetals.some((item)=>item.dataStatus!=="unavailable") ? "Partial" : "Unavailable",
    "real-estate": "Partial",
    "pharma-healthcare": "Partial",
  };
  const connectedSectorCount = Object.values(sectorCoverage).filter((status) => status === "Live" || status === "Partial").length;

  return (
    <div className="page sector-pulse-page">
      <Header />
      <main>
        <section className="sector-hero" aria-labelledby="sector-page-title">
          <div className="wrap sector-hero__layout">
            <div className="sector-hero__copy">
              <p className="eyebrow">Sector Pulse</p>
              <h1 id="sector-page-title">Read India’s economy sector by sector.</h1>
              <p>A source-led view of demand, credit, investment and operating activity—built to show what is known, delayed and still unavailable.</p>
            </div>
            <aside className="sector-hero__summary" aria-label="Sector Pulse coverage status">
              <p className="sector-kicker">Coverage status</p>
              <dl className="sector-stat-list">
                <div><dt>Sectors mapped</dt><dd>{sectors.length}</dd></div>
                <div><dt>Indicators mapped</dt><dd>{indicatorCount}</dd></div>
                <div><dt>Sectors connected</dt><dd className="sector-state">{connectedSectorCount}</dd></div>
              </dl>
              <p className="sector-summary-note">Coverage is derived from the validated indicators visible below. Unauthenticated or methodologically incompatible series remain explicitly unavailable.</p>
            </aside>
          </div>
        </section>

        <SectorJumpMenu sectors={sectors.map(({ id, name }) => ({ id, name }))} />

        <section className="sector-section sector-banking" id="banking-credit-liquidity" aria-labelledby="banking-title">
          <div className="wrap">
            <div className="sector-section-heading">
              <p className="eyebrow">Live official data</p>
              <h2 id="banking-title">Banking, credit &amp; liquidity</h2>
              <p>Fortnightly banking and money-stock signals, plus the RBI’s daily net-liquidity measure. Each reading retains its own period and provenance.</p>
            </div>
            {liveIndicators.length ? <>
              <div className="sector-metric-grid">
                {liveIndicators.map((indicator) => (
                  <article className={`sector-metric-card${indicator.name === "System liquidity" ? " sector-metric-card--liquidity" : ""}`} key={indicator.name}>
                    <div className="sector-metric-heading"><h3>{indicator.name}</h3><span>{indicator.classification === "derived" ? "Derived" : "Official"}</span></div>
                    <p className="sector-metric-value">{formatValue(indicator)}</p>
                    <p className="sector-metric-period">As at {displayDate(indicator.current.reportingPeriod)} · {indicator.frequency}</p>
                    <MiniTrend indicator={indicator} />
                    <div className="sector-metric-source">
                      <a className="source-link" href={indicator.current.sourceUrl} target="_blank" rel="noopener noreferrer">RBI source <ExternalLinkIcon /></a>
                      <span>Published {displayDate(indicator.current.publicationDate)}</span>
                      <span>Verified {displayTimestamp(indicator.current.verifiedAt)}</span>
                    </div>
                  </article>
                ))}
              </div>
              <details className="sector-history-disclosure" id="banking-history">
                <summary aria-controls="banking-history-table"><span>View full banking history</span><span>{observationCount} observations</span></summary>
                <div className="table-wrap sector-history-table" id="banking-history-table">
                  <table>
                    <caption>Official and derived Banking sector history represented in the trend charts</caption>
                    <thead><tr><th>Indicator</th><th>Period</th><th>Value</th><th>Classification</th><th>Published</th></tr></thead>
                    <tbody>{liveIndicators.flatMap((indicator) => indicator.history.map((point) => (
                      <tr key={`${indicator.name}-${point.reportingPeriod}`}><td>{indicator.name}</td><td>{displayDate(point.reportingPeriod)}</td><td>{indicator.unit === "percent" ? `${point.value.toFixed(2)}%` : `INR ${formatIndianNumber(point.value)} crore`}</td><td>{indicator.classification}</td><td>{displayDate(point.publicationDate)}</td></tr>
                    )))}</tbody>
                  </table>
                </div>
              </details>
              <div className="sector-banking-method">
                <p><strong>Credit–deposit ratio:</strong> bank credit outstanding ÷ aggregate deposits × 100, using the same RBI reporting date and institutional coverage.</p>
                <p><strong>System liquidity:</strong> RBI net liquidity injected, outstanding including the day’s operations. Positive means net injection; negative means net absorption.</p>
              </div>
            </> : <p className="sector-data-unavailable">Banking data is unavailable. No substitute values are shown.</p>}
          </div>
        </section>

        <section className="sector-section sector-automobiles" id="automobiles" aria-labelledby="automobiles-title">
          <div className="wrap">
            <div className="sector-section-heading auto-sector-heading">
              <p className="eyebrow">Live official data</p>
              <h2 id="automobiles-title">Automobiles</h2>
              <p>Monthly retail registrations reported by FADA from VAHAN data. These are registrations, not manufacturer wholesale dispatches.</p>
            </div>
            {automobileCategories.length ? <>
              <aside className="auto-sector-context" aria-label="Automobile reporting context">
                <span>Total vehicle retail · {formatMonth(autoData.currentPeriod)}</span>
                <strong>{formatIndianNumber(autoData.categories.totalVehicleRetail.current.registrations)}</strong>
                <span>MoM {formatChange(autoData.categories.totalVehicleRetail.momChange)} · YoY {formatChange(autoData.categories.totalVehicleRetail.yoyChange)}</span>
              </aside>
              <div className="auto-metric-grid">
                {automobileCategories.map((category) => (
                  <article className="sector-metric-card auto-metric-card" key={category.name}>
                    <div className="sector-metric-heading"><h3>{category.name}</h3><span>Official</span></div>
                    <p className="sector-metric-value">{formatIndianNumber(category.current.registrations as number, 0)}</p>
                    <div className="auto-change-grid">
                      <p className={`auto-change auto-change--${changeDirection(category.momChange)}`}><span>MoM</span><strong>{formatChange(category.momChange)}</strong></p>
                      <p className={`auto-change auto-change--${changeDirection(category.yoyChange)}`}><span>YoY</span><strong>{formatChange(category.yoyChange)}</strong></p>
                    </div>
                    <p className="sector-metric-period">{formatMonth(category.current.reportingPeriod)} · Retail registrations</p>
                    <AutoTrend category={category} />
                    <div className="sector-metric-source">
                      <a className="source-link" href={autoData.sourceUrl} target="_blank" rel="noopener noreferrer">FADA source <ExternalLinkIcon /></a>
                      <span>Published {displayDate(autoData.publicationDate)}</span>
                      <span>Verified {displayTimestamp(autoData.verifiedAt)}</span>
                    </div>
                  </article>
                ))}
                <article className="sector-metric-card auto-metric-card auto-metric-card--unavailable">
                  <div className="sector-metric-heading"><h3>EV penetration</h3><span>Derived</span></div>
                  <p className="sector-metric-value auto-unavailable-value">Unavailable</p>
                  <p className="sector-metric-period">No compatible exact monthly numerator</p>
                  <p className="sector-trend-unavailable">FADA’s release does not provide an exact monthly EV registration count compatible with the monthly total. No estimate is substituted.</p>
                  <div className="sector-metric-source">
                    <a className="source-link" href={autoData.sourceUrl} target="_blank" rel="noopener noreferrer">FADA source <ExternalLinkIcon /></a>
                    <span>Published {displayDate(autoData.publicationDate)}</span>
                    <span>Verified {displayTimestamp(autoData.verifiedAt)}</span>
                  </div>
                </article>
              </div>
              <details className="sector-history-disclosure auto-history-disclosure" id="automobile-history">
                <summary aria-controls="automobile-history-table"><span>View full automobile history</span><span>{automobileHistoryCount} observations</span></summary>
                <div className="table-wrap sector-history-table" id="automobile-history-table">
                  <table>
                    <caption>Official FADA monthly automobile retail history represented in the trend charts</caption>
                    <thead><tr><th>Reporting month</th><th>Category</th><th>Retail registrations</th><th>MoM</th><th>YoY</th><th>Status</th><th>Source</th></tr></thead>
                    <tbody>{automobileCategories.flatMap((category) => category.history.map((point) => (
                      <tr key={`${category.name}-${point.reportingPeriod}`}><td>{formatMonth(point.reportingPeriod)}</td><td>{category.name}</td><td>{point.available === false ? "Unavailable" : formatIndianNumber(point.registrations as number, 0)}</td><td>{point.momChange == null ? "Unavailable" : formatChange(point.momChange)}</td><td>{point.yoyChange == null ? "Unavailable" : formatChange(point.yoyChange)}</td><td>{point.status === "official-comparable" ? "Official comparable" : point.available === false ? "Unavailable" : "Official"}</td><td>{point.available === false ? "—" : <a className="source-link" href={point.sourceUrl ?? autoData.sourceUrl} target="_blank" rel="noopener noreferrer">FADA <ExternalLinkIcon /></a>}</td></tr>
                    )))}</tbody>
                  </table>
                </div>
              </details>
              <div className="auto-methodology">
                <p>FADA represents retail registrations, not manufacturer wholesale dispatches.</p>
                <p>Registration timing can differ from the actual purchase date.</p>
                <p>Month-on-month comparisons may be affected by festivals and differing month lengths.</p>
                <p>Year-on-year comparisons can be distorted by festive-calendar shifts and base effects.</p>
                <p>EV penetration is derived only when compatible EV and total registrations are available for the same period.</p>
              </div>
              <aside className="auto-comparison-note" aria-label="FADA comparison-value disclosure">
                <strong>About comparable values</strong>
                <p>January 2026 is an official same-category comparator from FADA’s February release, so no January MoM or YoY is shown. FADA’s October 2026 release restates its October 2025 comparison values; headline YoY uses those current-release comparators while the original October release remains preserved separately.</p>
              </aside>
              <p className="auto-coverage-summary">Coverage: 1,468 of 1,469 RTOs. October 2026 registration data for three-wheelers, commercial vehicles and tractors excludes Telangana.</p>
              <details className="auto-coverage-disclosure" id="fada-coverage-notes">
                <summary id="fada-coverage-notes-summary" aria-controls="fada-coverage-notes-content">View complete FADA coverage notes</summary>
                <div id="fada-coverage-notes-content">
                  <p>{autoData.coverageDisclaimer}</p>
                </div>
              </details>
            </> : <p className="sector-data-unavailable">Automobile data is unavailable. No substitute values are shown.</p>}
          </div>
        </section>

        <section className="sector-section sector-infrastructure" id="infrastructure-capex" aria-labelledby="infrastructure-title">
          <div className="wrap">
            <div className="sector-section-heading"><p className="eyebrow">Live official data</p><h2 id="infrastructure-title">Infrastructure &amp; Capex</h2><p>Public investment and industrial-input signals from validated CGA and MoSPI releases. Monthly index growth is kept separate from cumulative fiscal-year expenditure.</p></div>
            <div className="infra-metric-grid">{orderedInfrastructure.map(indicator=>indicator.id==="steelProduction"?<MetalsCard key="infrastructure-steel-production" indicator={orderedMetals.find(item=>item.id==="crudeSteelProduction") as MetalsIndicator}/>:<InfrastructureCard key={indicator.id} indicator={indicator}/>)}</div>
            <details className="sector-history-disclosure" id="infrastructure-history"><summary aria-controls="infrastructure-history-table"><span>View full infrastructure history</span><span>{infrastructureHistoryCount} slots</span></summary><div className="table-wrap sector-history-table" id="infrastructure-history-table"><table><caption>Validated observations represented in Infrastructure &amp; Capex cards; missing monthly slots are explicit</caption><thead><tr><th>Indicator</th><th>Period</th><th>Value</th><th>Basis</th><th>Status</th><th>Source</th></tr></thead><tbody>{orderedInfrastructure.flatMap(indicator=>indicator.history.length?indicator.history.map(point=><tr key={`${indicator.id}-${point.reportingPeriod}`}><td>{indicator.label}</td><td>{/^\d{4}-\d{2}$/.test(point.reportingPeriod)?formatMonth(point.reportingPeriod):point.reportingPeriod}</td><td>{point.value===null?"Unavailable":indicator.id==="unionCapitalExpenditure"?`INR ${formatIndianNumber(point.value,0)} crore`:`${formatIndianNumber(point.value,1)}%`}</td><td>{indicator.id==="unionCapitalExpenditure"?"Cumulative FY actual":"Monthly YoY index growth"}</td><td>{point.status}</td><td>{point.sourceUrl?<a className="source-link" href={point.sourceUrl} target="_blank" rel="noopener noreferrer">Official <ExternalLinkIcon/></a>:"Unavailable"}</td></tr>):[<tr key={`${indicator.id}-unavailable`}><td>{indicator.label}</td><td>Unavailable</td><td>Unavailable</td><td>{indicator.methodology}</td><td>Unavailable</td><td><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">Official source <ExternalLinkIcon/></a></td></tr>])}</tbody></table></div></details>
            <div className="infra-methodology"><p><strong>Capex:</strong> cumulative Union Government capital expenditure; Budget utilisation uses the compatible full-year Budget Estimate. A YoY rate is withheld without a compatible previous-year cumulative value.</p><p><strong>IIP:</strong> official monthly use-based indices, base 2022-23. Published YoY growth is shown; it is not a sequential monthly change.</p><p><strong>Unavailable series:</strong> no estimate or alternate electricity measure is substituted when the intended official source cannot be authenticated.</p></div>
          </div>
        </section>

        <section className="sector-section sector-travel" aria-labelledby="travel-title"><div className="wrap"><div className="sector-section-heading"><p className="eyebrow">Live official data</p><h2 id="travel-title">Travel &amp; Transport</h2><p>Monthly transport activity and fuel-demand signals from authenticated official releases. Fuel consumption is supporting demand context—not a passenger or freight measure.</p></div><div className="travel-metric-grid">{orderedTravel.map(indicator=><TravelCard key={indicator.id} indicator={indicator}/>)}</div><details className="sector-history-disclosure" id="travel-history"><summary aria-controls="travel-history-table"><span>View full travel history</span><span>{travelHistoryCount} slots</span></summary><div className="table-wrap sector-history-table" id="travel-history-table"><table><caption>Validated Travel &amp; Transport monthly history; unavailable periods remain explicit</caption><thead><tr><th>Indicator</th><th>Period</th><th>Value</th><th>Scope</th><th>Status</th><th>Source</th></tr></thead><tbody>{orderedTravel.flatMap(indicator=>indicator.history.length?indicator.history.map(point=><tr key={`${indicator.id}-${point.reportingPeriod}`}><td>{indicator.title}</td><td>{formatMonth(point.reportingPeriod)}</td><td>{point.value===null?"Unavailable":`${formatIndianNumber(point.value,0)} TMT`}</td><td>{indicator.scope}</td><td>{point.status}</td><td>{point.sourceUrl?<a className="source-link" href={point.sourceUrl} target="_blank" rel="noopener noreferrer">Official <ExternalLinkIcon/></a>:"Unavailable"}</td></tr>):[<tr key={`${indicator.id}-unavailable`}><td>{indicator.title}</td><td>Unavailable</td><td>Unavailable</td><td>{indicator.statusDisclosure}</td><td>Unavailable</td><td><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">Official source <ExternalLinkIcon/></a></td></tr>])}</tbody></table></div></details><div className="travel-methodology"><p><strong>Fuel demand:</strong> PPAC provisional domestic market demand in thousand metric tonnes. Petrol, diesel and ATF remain separate.</p><p><strong>Comparisons:</strong> MoM uses the immediately preceding calendar month; YoY uses the exact same month one year earlier.</p><p><strong>Source limits:</strong> air, rail and major-port values remain unavailable until a recurring structured official series passes the same validation.</p></div></div></section>

        <section className="sector-section sector-it" aria-labelledby="it-title">
          <div className="wrap">
            <div className="sector-section-heading"><p className="eyebrow">Live official data</p><h2 id="it-title">IT &amp; Digital Economy</h2><p>Official export, connectivity and data-usage signals across different reporting frequencies. Digital payments represent payment activity, not technology-company revenue.</p></div>
            <div className="it-metric-grid">{orderedIt.map(indicator=><ItCard key={indicator.id} indicator={indicator}/>)}</div>
            <details className="sector-history-disclosure" id="it-history">
              <summary aria-controls="it-history-table"><span>View full IT &amp; digital history</span><span>{itHistoryCount} observations</span></summary>
              <div className="table-wrap sector-history-table" id="it-history-table"><table><caption>Validated IT &amp; Digital Economy observations; monthly, quarterly and annual frequencies remain separate</caption><thead><tr><th>Indicator</th><th>Period</th><th>Value</th><th>Frequency</th><th>Status</th><th>Source</th></tr></thead><tbody>{orderedIt.flatMap(indicator=>indicator.history.length?indicator.history.map(point=><tr key={`${indicator.id}-${point.reportingPeriod}`}><td>{indicator.title}</td><td>{formatItPeriod(point.reportingPeriod)}</td><td>{point.value===null?"Unavailable":indicator.id==="computerServicesExports"?`INR ${formatIndianNumber(point.value,0)} crore`:indicator.id==="broadbandSubscribers"?`${formatIndianNumber(point.value,2)} million`:indicator.id==="wirelessDataUsage"?`${formatIndianNumber(point.value,0)} PB`:`${formatIndianNumber(point.value,2)} GB`}</td><td>{indicator.frequency}</td><td>{point.status}</td><td>{point.sourceUrl?<a className="source-link" href={point.sourceUrl} target="_blank" rel="noopener noreferrer">Official <ExternalLinkIcon/></a>:"Unavailable"}</td></tr>):[<tr key={`${indicator.id}-unavailable`}><td>{indicator.title}</td><td>Unavailable</td><td>Unavailable</td><td>{indicator.frequency}</td><td>{indicator.statusDisclosure}</td><td><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">Official source <ExternalLinkIcon/></a></td></tr>])}</tbody></table></div>
            </details>
            <div className="it-methodology"><p><strong>Exports:</strong> RBI’s annual computer-services survey is not mixed with STPI registrations or quarterly balance-of-payments estimates.</p><p><strong>Telecom:</strong> monthly broadband subscribers and quarterly wireless-data measures retain their own periods and scopes.</p><p><strong>Company metrics:</strong> revenue, TCV, margins, attrition and hiring are not aggregated because filing definitions differ. Currency sensitivity is contextual, not causal.</p></div>
          </div>
        </section>

        <section className="sector-section sector-fiscal-context" aria-labelledby="fiscal-context-title">
          <div className="wrap">
            <div className="sector-section-heading"><p className="eyebrow">Connected official data</p><h2 id="fiscal-context-title">Government &amp; Fiscal Context</h2><p>Union Government cumulative accounts reused directly from the validated Fiscal Tracker. Monthly provisional actuals remain separate from full-year Budget Estimates.</p></div>
            <div className="fiscal-context-grid">
              {fiscalContextItems.map((item) => <FiscalContextCard key={item.indicatorId} item={item} />)}
              <article className="sector-metric-card fiscal-context-card fiscal-context-card--ratio">
                <div className="sector-metric-heading"><h3>Fiscal deficit against Budget Estimate</h3><span>Derived</span></div>
                <p className="sector-metric-value">{formatIndianNumber(fiscalBudgetUse, 1)}%</p>
                <p className="sector-metric-period">Year-to-date actual ÷ compatible full-year Budget Estimate</p>
                <div className="sector-metric-source"><span>Numerator and denominator retain CGA provenance</span><span>{fiscalData.referencePeriod}</span></div>
              </article>
            </div>
            <div className="fiscal-context-method"><p><strong>Coverage:</strong> Union Government only; figures are cumulative unaudited provisional actuals, not monthly flows or general-government totals.</p><p><strong>Unavailable here:</strong> GST collections, borrowing and UPI remain outside this section until compatible validated integrations exist.</p><Link className="sector-related-link" href="/fiscal-tracker">Open the validated Fiscal Tracker</Link></div>
          </div>
        </section>

        <section className="sector-section sector-energy" aria-labelledby="energy-title">
          <div className="wrap">
            <div className="sector-section-heading"><p className="eyebrow">Connected official data</p><h2 id="energy-title">Energy</h2><p>Monthly domestic petrol and diesel consumption from PPAC provides a verified demand lens. It is not mixed with daily commodity prices, refinery economics or electricity-system measures.</p></div>
            <div className="travel-metric-grid energy-metric-grid">
              {energyDemandIndicators.map((indicator) => <TravelCard key={`energy-${indicator.id}`} indicator={indicator} />)}
            </div>
            <div className="travel-methodology"><p><strong>Measure:</strong> monthly domestic petroleum-product consumption in thousand metric tonnes. It is a volume series, not a price or sales-revenue measure.</p><p><strong>Current boundary:</strong> Brent, Indian crude basket, natural-gas pricing, refinery throughput and margins, power demand and renewable additions remain unavailable here until independently validated source integrations exist.</p></div>
          </div>
        </section>

        <section className="sector-section sector-consumer" aria-labelledby="consumer-title">
          <div className="wrap">
            <div className="sector-section-heading"><p className="eyebrow">Connected official data</p><h2 id="consumer-title">Consumer &amp; FMCG</h2><p>Tractor retail registrations are shown as a rural-demand proxy. They remain a vehicle-registration series, not a direct measure of household spending or FMCG volumes.</p></div>
            <div className="consumer-metric-grid">{tractorCategory ? <ConsumerTractorCard category={tractorCategory} /> : null}</div>
            <div className="consumer-methodology"><p><strong>Proxy definition:</strong> FADA tractor retail registrations sourced from VAHAN. They may reflect rural-linked activity but are not manufacturer dispatches, household consumption, farm income or a direct FMCG-demand series.</p><p><strong>Direct indicators still missing:</strong> rural and urban consumption, FMCG volume growth, rural wages, monsoon progress, GST and consumer confidence. General CPI is not relabelled as food inflation.</p><Link className="sector-related-link" href="/inflation-tracker">Open the validated Inflation Tracker</Link></div>
          </div>
        </section>

        <section className="sector-section sector-metals" aria-labelledby="metals-title">
          <div className="wrap">
            <div className="sector-section-heading"><p className="eyebrow">Connected official data</p><h2 id="metals-title">Metals &amp; Mining</h2><p>India steel production, consumption and trade observations parsed from the Ministry of Steel’s monthly report. Monthly flows and cumulative financial-year totals remain visibly distinct.</p></div>
            <div className="metals-metric-grid">{orderedMetals.map((indicator)=><MetalsCard key={indicator.id} indicator={indicator}/>)}</div>
            <details className="sector-history-disclosure" id="metals-history"><summary aria-controls="metals-history-table"><span>View official steel comparisons</span><span>{orderedMetals.reduce((total,item)=>total+item.history.length,0)} observations</span></summary><div className="table-wrap sector-history-table" id="metals-history-table"><table><thead><tr><th>Indicator</th><th>Period</th><th>Value</th><th>Status</th><th>Source</th></tr></thead><tbody>{orderedMetals.flatMap((indicator)=>indicator.history.map((point)=><tr key={`${indicator.id}-${point.reportingPeriod}`}><td>{indicator.label}</td><td>{formatMonth(point.reportingPeriod)}</td><td>{formatIndianNumber(point.value,3)} Mt</td><td>{point.status.replaceAll("-"," ")}</td><td><a className="source-link" href={indicator.sourceUrl} target="_blank" rel="noopener noreferrer">Official report <ExternalLinkIcon/></a></td></tr>))}</tbody></table></div></details>
            <div className="travel-methodology"><p><strong>Current scope:</strong> crude-steel production is a monthly India observation; finished-steel consumption is April–September cumulative; imports and exports are monthly provisional flows.</p><p><strong>Unavailable:</strong> aluminium, copper, iron ore, coal, global commodities and China series remain outside the live module until separate official-source contracts pass validation. No chart values are read by eye.</p></div>
          </div>
        </section>

        <section className="sector-section sector-real-estate" aria-labelledby="real-estate-title"><div className="wrap"><div className="sector-section-heading"><p className="eyebrow">Connected official data</p><h2 id="real-estate-title">Real Estate</h2><p>The RBI’s directly published national House Price Index reading provides a verified price signal across eighteen major cities. It is not a housing-sales, launch or inventory measure.</p></div><div className="real-estate-grid"><RealEstateCard/></div><div className="travel-methodology"><p><strong>Coverage:</strong> All-India HPI compiled quarterly from registration-authority transaction data; base 2022-23=100.</p><p><strong>Still unavailable:</strong> housing sales, launches, absorption, unsold inventory, office leasing and vacancy. A trend will be added only from compatible full-precision observations.</p></div></div></section>

        <section className="sector-section sector-pharma" aria-labelledby="pharma-title"><div className="wrap"><div className="sector-section-heading"><p className="eyebrow">Connected official data</p><h2 id="pharma-title">Pharma &amp; Healthcare</h2><p>Monthly “Drugs &amp; Pharmaceuticals” merchandise exports from the Department of Commerce Quick Estimates. Monthly and financial-year-to-date values remain separate.</p></div><div className="pharma-grid"><PharmaExportCard/></div><div className="travel-methodology"><p><strong>Commodity and currency:</strong> the official Quick Estimates group “Drugs &amp; Pharmaceuticals”, reported in US$ million. Exports include re-exports under the source methodology.</p><p><strong>Still unavailable:</strong> domestic pharma sales, US generics, approvals, pricing, API costs and hospital occupancy. No company filing is aggregated into this national trade series.</p></div></div></section>

        <section className="sector-section" aria-labelledby="drivers-title"><div className="wrap"><div className="sector-section-heading"><p className="eyebrow">Cross-sector lens</p><h2 id="drivers-title">Five forces connect the signals.</h2><p>No sector moves alone. These lenses connect releases without collapsing them into an unverified score.</p></div><div className="driver-grid">{drivers.map((driver) => <article className="driver-card" key={driver.name}><h3>{driver.name}</h3><p>{driver.description}</p><span>{driver.sectors}</span></article>)}</div></div></section>

        <section className="sector-section sector-register" aria-labelledby="register-title"><div className="wrap"><div className="sector-section-heading"><p className="eyebrow">Coverage register</p><h2 id="register-title">The indicators behind each sector.</h2><p>Open a sector to see its planned series, update frequency and primary source owner.</p></div><div className="sector-register-grid">{sectors.map((sector) => <details className="sector-register-card" key={sector.id}><summary><span className="sector-card-title"><strong>{sector.name}</strong><span>{sector.description}</span></span><span className="sector-card-count">{sectorCoverage[sector.id] ?? `${sector.indicators.length} indicators`}</span></summary><div className="sector-card-body"><div className="sector-source-row" aria-label="Primary sources">{sector.sources.map((source) => <span key={source}>{source}</span>)}</div><div className="sector-indicator-list" role="list">{sector.indicators.map((indicator) => <div className="sector-indicator" role="listitem" key={`${sector.id}-${indicator.name}`}><strong>{indicator.name}</strong><span>{indicator.frequency}</span><small>{sector.id === banking?.id ? "Live · official RBI" : sector.id === "automobiles" ? "Live · official FADA" : sector.id === "infrastructure-capex" ? "Partial · CGA / MoSPI; source-limited series disclosed" : sector.id === "travel-transportation" ? "Partial · official PPAC; source-limited series disclosed" : sector.id === "it-technology" ? "Partial · official RBI / TRAI; source-limited series disclosed" : sector.id === "government-fiscal-context" ? ["Fiscal deficit", "Government capex", "Tax collections", "Revenue expenditure"].includes(indicator.name) ? "Live · validated CGA contract" : "Unavailable · not yet integrated" : sector.id === "energy" ? indicator.name === "Petrol and diesel consumption" ? "Live · validated PPAC contract" : "Unavailable · not yet integrated" : sector.id === "consumer-fmcg" ? indicator.name === "Tractor sales" ? "Live · validated FADA contract" : indicator.name === "Food inflation" ? "Available in the Inflation Tracker; not relabelled here" : "Unavailable · not yet integrated" : sector.id === "metals-mining" ? ["Steel production","India steel consumption","Metals exports and imports"].includes(indicator.name) ? "Live · Ministry of Steel monthly report" : "Unavailable · not yet integrated" : "Integration pending"}</small></div>)}</div>{"relatedRoute" in sector && sector.relatedRoute ? <Link className="sector-related-link" href={sector.relatedRoute}>Open the validated Fiscal Tracker</Link> : null}</div></details>)}</div></div></section>

        <section className="sector-section sector-method" aria-labelledby="method-title"><div className="wrap sector-method__layout"><div className="sector-section-heading"><p className="eyebrow">Data standard</p><h2 id="method-title">Designed to fail honestly.</h2><p>A delayed release never becomes a made-up reading. Last validated observations remain attached to their actual reporting periods.</p></div><div className="sector-method-list"><article><span>01</span><div><h3>Actual</h3><p>Published by the named official source.</p></div></article><article><span>02</span><div><h3>Derived</h3><p>Calculated only from compatible validated observations, with the method disclosed.</p></div></article><article><span>03</span><div><h3>Unavailable</h3><p>Shown when identity, period, units or reconciliation cannot be verified.</p></div></article></div></div></section>
      </main>
      <Footer />
    </div>
  );
}
