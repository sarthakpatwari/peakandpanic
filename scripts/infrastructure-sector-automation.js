"use strict";

const fs = require("node:fs");
const https = require("node:https");
const { constants } = require("node:crypto");
const core = require("./rbi-automation");
const fiscal = require("./fiscal-automation");

const IIP_URL = "https://api.mospi.gov.in/api/iip/getIIPData?frequency=Monthly&base_year=2022-23&type=Use-based%20category&viz_req=true";
const RELEASE_URL = core.URLS.mospiReleases;
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const IIP_SERIES = Object.freeze({
  iipCapitalGoods: { label: "IIP Capital Goods", category: "Capital Goods" },
  iipInfrastructureConstructionGoods: { label: "IIP Infrastructure/Construction Goods", category: "Infrastructure/ Construction Goods" },
});
const INDICATOR_IDS = Object.freeze(["unionCapitalExpenditure", ...Object.keys(IIP_SERIES), "eightCoreIndustries", "steelProduction", "cementProduction", "electricityActivity"]);

function finite(value) { return typeof value === "number" && Number.isFinite(value); }
function officialUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" && ["api.mospi.gov.in","www.mospi.gov.in","mospi.gov.in","cga.nic.in","www.cga.nic.in","eaindustry.nic.in","www.eaindustry.nic.in","steel.gov.in","www.steel.gov.in","cea.nic.in","www.cea.nic.in"].includes(url.hostname); }
  catch { return false; }
}
function validateRedirect(from,to,allowedHosts){const target=new URL(to,from);if(target.protocol!=="https:"||!allowedHosts.includes(target.hostname))throw new Error("Redirect left the official-source allowlist");return target.href;}
function requestOfficial(url,{accept="*/*",body=null,maxBytes=5*1024*1024,allowedHosts,returnResponse=false,redirects=0}={}){
  const parsed=new URL(url);if(parsed.protocol!=="https:"||!allowedHosts.includes(parsed.hostname))return Promise.reject(new Error("Request URL is outside the official-source allowlist"));if(redirects>4)return Promise.reject(new Error("Too many official-source redirects"));
  return new Promise((resolve,reject)=>{const req=https.request({protocol:parsed.protocol,hostname:parsed.hostname,port:parsed.port||443,path:parsed.pathname+parsed.search,method:body?"POST":"GET",headers:{"User-Agent":"PeakAndPanicData/1.0","Accept":accept,...(body?{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}:{})},secureOptions:parsed.hostname==="api.mospi.gov.in"?constants.SSL_OP_LEGACY_SERVER_CONNECT:undefined,timeout:30000},res=>{if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();let next;try{next=validateRedirect(url,res.headers.location,allowedHosts);}catch(error){reject(error);return;}requestOfficial(next,{accept,body,maxBytes,allowedHosts,returnResponse,redirects:redirects+1}).then(resolve,reject);return;}let size=0,chunks=[];res.on("data",chunk=>{size+=chunk.length;if(size>maxBytes){req.destroy(new Error("Official response exceeds size limit"));return;}chunks.push(chunk);});res.on("end",()=>{if(res.statusCode<200||res.statusCode>=300){reject(new Error(`Official source returned HTTP ${res.statusCode}`));return;}const text=Buffer.concat(chunks).toString("utf8");resolve(returnResponse?{text,headers:res.headers,statusCode:res.statusCode}:text);});});req.on("timeout",()=>req.destroy(new Error("Official source request timed out")));req.on("error",reject);if(body)req.write(body);req.end();});
}
function headerDate(headers){const raw=headers?.["last-modified"];if(!raw)return null;const date=new Date(raw);return Number.isNaN(date.valueOf())?null:date.toISOString().slice(0,10);}
function period(year, month) {
  const index = MONTHS.findIndex((item) => item.toLowerCase() === String(month).trim().toLowerCase());
  if (!Number.isInteger(year) || index < 0) throw new Error("Invalid IIP reporting period");
  return `${year}-${String(index + 1).padStart(2, "0")}`;
}
function strictNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim() || !/^-?\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const result = Number(value); return Number.isFinite(result) ? result : null;
}
function validDate(value) { if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const [year,month,day]=value.split("-").map(Number),date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day; }
function validTimestamp(value) { return typeof value==="string"&&!Number.isNaN(Date.parse(value)); }
function shiftPeriod(value, offset) { const [year,month]=value.split("-").map(Number),date=new Date(Date.UTC(year,month-1+offset,1)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}`; }
function chartSegments(history) { const result=[];let segment=[];for(const point of history){if(finite(point.value))segment.push(point);else if(segment.length){result.push(segment);segment=[];}}if(segment.length)result.push(segment);return result; }
function releaseMetadata(payload, latestPeriod) {
  if (!payload || payload.status !== "success" || !Array.isArray(payload.data)) throw new Error("Invalid MoSPI release metadata response");
  const [year, month] = latestPeriod.split("-").map(Number), monthName = MONTHS[month - 1];
  const matches = payload.data.filter((item) => {
    const title = String(item.title || "").replace(/\s+/g, " ").trim();
    return title.includes("Index of Industrial Production") && title.includes("2022-23") && new RegExp(`\\b${monthName}\\s+${year}\\b`, "i").test(title) && item.file_one?.filemime === "application/pdf";
  });
  if (matches.length !== 1) throw new Error(matches.length ? "Conflicting MoSPI IIP release metadata" : "Matching MoSPI IIP release metadata unavailable");
  const item = matches[0], publicationDate = String(item.published_year || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publicationDate)) throw new Error("Invalid MoSPI IIP publication date");
  const sourceUrl = new URL(item.file_one.path, "https://www.mospi.gov.in/").href;
  if (!officialUrl(sourceUrl)) throw new Error("Invalid MoSPI IIP source URL");
  return { publicationDate, sourceUrl, title: String(item.title).replace(/\s+/g, " ").trim() };
}
function parseIipSeries(payload, metadata, timestamps, id) {
  if (!payload || payload.statusCode !== true || !Array.isArray(payload.data)) throw new Error("Invalid MoSPI IIP response");
  if(!IIP_SERIES[id]||!validDate(metadata?.publicationDate)||!officialUrl(metadata?.sourceUrl)||!validTimestamp(timestamps?.fetchedAt)||!validTimestamp(timestamps?.verifiedAt))throw new Error("Invalid MoSPI IIP provenance");
  const definition=IIP_SERIES[id];
    const seen = new Map();
    for (const row of payload.data) {
      if (row.category !== definition.category) continue;
      if (row.base_year !== "2022-23" || row.type !== "Use-based category" || String(row.sub_category || "") !== "") throw new Error(`Wrong ${definition.label} series identity`);
      const reportingPeriod = period(Number(row.year), row.month), indexValue = strictNumber(row.index), growth = strictNumber(row.growth_rate);
      if (indexValue === null || indexValue < 0 || growth === null) throw new Error(`Invalid ${definition.label} observation`);
      const point = { reportingPeriod, value: growth, indexValue, unit: "percent YoY", status: "official", revisionStatus: "current-api-vintage", publicationDate: metadata.publicationDate, sourceUrl: metadata.sourceUrl };
      const prior = seen.get(reportingPeriod);
      if (prior) throw new Error(`${JSON.stringify(prior)===JSON.stringify(point)?"Duplicate":"Conflicting duplicate"} ${definition.label} period`);
      seen.set(reportingPeriod, point);
    }
    const available = [...seen.values()].sort((a,b) => a.reportingPeriod.localeCompare(b.reportingPeriod));
    if (!available.length) throw new Error(`${definition.label} observations unavailable`);
    const current = available.at(-1),comparisonPeriod=shiftPeriod(current.reportingPeriod,-12),comparable=seen.get(comparisonPeriod);
    if(!comparable)throw new Error(`${definition.label} previous-year comparable unavailable`);
    const calculatedGrowth=(current.indexValue/comparable.indexValue-1)*100;
    if(!finite(calculatedGrowth)||Math.abs(calculatedGrowth-current.value)>0.25)throw new Error(`${definition.label} reported growth does not reconcile`);
    const history=Array.from({length:12},(_,index)=>{const reportingPeriod=shiftPeriod(current.reportingPeriod,index-11);return seen.get(reportingPeriod)||{reportingPeriod,value:null,indexValue:null,unit:"percent YoY",status:"unavailable",revisionStatus:null,publicationDate:null,sourceUrl:null};});
    return {
      id, label: definition.label, value: current.value, unit: "percent YoY", reportingPeriod: current.reportingPeriod,
      comparisonPeriod, changeType: "monthly-year-on-year-index-growth", currentRawValue: current.indexValue, comparableRawValue: comparable.indexValue,
      calculation: { method: "(current IIP index / same-month previous-year IIP index − 1) × 100; reconciled to MoSPI published growth", numerator: current.indexValue, denominator: comparable.indexValue, calculatedValue: calculatedGrowth, unroundedValue: current.value, displayRoundedValue: Number(current.value.toFixed(1)) },
      observationStatus: "official", revisionStatus:"current-api-vintage", publicationDate: metadata.publicationDate, fetchedAt: timestamps.fetchedAt, verifiedAt: timestamps.verifiedAt,
      dataStatus: "current", statusDisclosure: null,
      sourceName: "Ministry of Statistics and Programme Implementation — Index of Industrial Production", sourceUrl: metadata.sourceUrl,
      methodology: `Monthly use-based IIP category, base 2022-23. Index level ${current.indexValue}; growth is the official YoY rate.`, history,
      lastKnownGood: { reportingPeriod: current.reportingPeriod, verifiedAt: timestamps.verifiedAt, sourceUrl: metadata.sourceUrl },
    };
}
function parseIip(payload, metadata, timestamps) {
  return Object.fromEntries(Object.keys(IIP_SERIES).map(id=>[id,parseIipSeries(payload,metadata,timestamps,id)]));
}
function capexIndicator(dataset, timestamps) {
  const current = dataset?.monthly?.actuals?.capitalExpenditure, budget = dataset?.annual?.budgetEstimates?.capitalExpenditure;
  if (!current || !budget || current.unit !== "INR crore" || budget.unit !== "INR crore" || current.fiscalYear !== budget.fiscalYear || current.coverage !== "year-to-date" || budget.coverage !== "full-year" || current.frequency!=="monthly"||budget.frequency!=="annual"||current.cumulative!==true||budget.cumulative!==true||!finite(current.value) || !finite(budget.value) || current.value < 0 || budget.value <= 0 || !officialUrl(current.source?.sourceUrl)||!validDate(current.endDate)||!validDate(current.source?.publicationDate)||!validTimestamp(timestamps?.fetchedAt)||!validTimestamp(timestamps?.verifiedAt)) throw new Error("Invalid CGA capital-expenditure records");
  const utilization = current.value / budget.value * 100;
  return {
    id: "unionCapitalExpenditure", label: "Union Government capital expenditure", value: current.value, unit: "INR crore", reportingPeriod: current.referencePeriod, reportingPeriodEnd: current.endDate,
    comparisonPeriod: null, changeType: "cumulative-financial-year-actual", currentRawValue: current.value, comparableRawValue: null,
    calculation: { method: "Cumulative capital expenditure / full-year Budget Estimate × 100", numerator: current.value, denominator: budget.value, unroundedValue: utilization, displayRoundedValue: Number(utilization.toFixed(1)), unit: "percent of Budget Estimate" },
    observationStatus: current.estimateClass, revisionStatus:current.estimateClass, publicationDate: current.source.publicationDate, fetchedAt: timestamps.fetchedAt, verifiedAt: timestamps.verifiedAt, dataStatus:"current", statusDisclosure:null,
    sourceName: "Controller General of Accounts — Union Government Accounts at a Glance", sourceUrl: current.source.sourceUrl,
    methodology: "Cumulative Union Government capital expenditure. No YoY is shown because a compatible previous-year cumulative observation is not present in the validated contract.",
    history: [{ reportingPeriod: current.referencePeriod, value: current.value, unit: current.unit, status: current.estimateClass, publicationDate: current.source.publicationDate, sourceUrl: current.source.sourceUrl }],
    lastKnownGood: { reportingPeriod: current.referencePeriod, verifiedAt: current.verifiedAt, sourceUrl: current.source.sourceUrl },
  };
}
function unavailable(id, label, sourceName, sourceUrl, reason) { return { id, label, value: null, unit: null, reportingPeriod: null, comparisonPeriod: null, changeType: null, currentRawValue: null, comparableRawValue: null, calculation: null, observationStatus: "unavailable", publicationDate: null, fetchedAt: null, verifiedAt: null, dataStatus:"unavailable", statusDisclosure:reason, sourceName, sourceUrl, methodology: reason, history: [], lastKnownGood: null }; }
function unavailableIndicators() { return {
  eightCoreIndustries: unavailable("eightCoreIndustries", "Eight Core Industries", "Office of the Economic Adviser", "https://www.eaindustry.nic.in/?comp_code=C020000001", "The official release host cannot currently be authenticated by the automated HTTPS client; no value is substituted."),
  steelProduction: unavailable("steelProduction", "Steel production", "Ministry of Steel / Office of the Economic Adviser", "https://steel.gov.in/monthly-summary", "No authenticated compatible monthly physical-production series is currently available to this updater."),
  cementProduction: unavailable("cementProduction", "Cement production", "Office of the Economic Adviser", "https://www.eaindustry.nic.in/?comp_code=C020000001", "The official Eight Core Industries release host cannot currently be authenticated by the automated HTTPS client."),
  electricityActivity: unavailable("electricityActivity", "Electricity production activity", "Office of the Economic Adviser", "https://www.eaindustry.nic.in/?comp_code=C020000001", "The intended measure is Eight Core Industries electricity-production YoY; it is unavailable because the official release host cannot currently be authenticated. Other electricity measures are not mixed in."),
}; }
function scrub(value) { const copy = JSON.parse(JSON.stringify(value)); const walk = item => { if (!item || typeof item !== "object") return; delete item.fetchedAt; delete item.verifiedAt; delete item.generatedAt; Object.values(item).forEach(walk); }; walk(copy); return copy; }
function validateDataset(dataset) {
  if (!dataset || dataset.schemaVersion !== 1 || dataset.sectorId !== "infrastructure-capex" || !validTimestamp(dataset.generatedAt) || !dataset.indicators || JSON.stringify(Object.keys(dataset.indicators).sort())!==JSON.stringify([...INDICATOR_IDS].sort())) throw new Error("Invalid infrastructure dataset identity");
  const ids = new Set();
  for (const [key,indicator] of Object.entries(dataset.indicators)) {
    if (indicator.id!==key || ids.has(indicator.id) || !indicator.label || !officialUrl(indicator.sourceUrl)) throw new Error("Invalid or duplicate infrastructure indicator"); ids.add(indicator.id);
    if (indicator.observationStatus === "unavailable") { if (indicator.dataStatus!=="unavailable"||indicator.value !== null || indicator.history.length||indicator.publicationDate!==null) throw new Error("Unavailable indicator contains data"); continue; }
    if (!["current","last-known-good"].includes(indicator.dataStatus)||!finite(indicator.value) || !indicator.reportingPeriod || !validDate(indicator.publicationDate)||!validTimestamp(indicator.fetchedAt)||!validTimestamp(indicator.verifiedAt)||!indicator.history.length) throw new Error("Invalid live infrastructure indicator");
    if(indicator.dataStatus==="last-known-good"&&!indicator.statusDisclosure)throw new Error("Last-known-good disclosure missing");
    if(key==="unionCapitalExpenditure"){
      if(indicator.unit!=="INR crore"||indicator.revisionStatus!=="unaudited-provisional-actual"||!validDate(indicator.reportingPeriodEnd)||indicator.changeType!=="cumulative-financial-year-actual"||!finite(indicator.calculation?.numerator)||!finite(indicator.calculation?.denominator)||indicator.calculation.denominator<=0||Math.abs(indicator.calculation.unroundedValue-indicator.calculation.numerator/indicator.calculation.denominator*100)>1e-9)throw new Error("Invalid capital-expenditure calculation");
    }else{
      if(!IIP_SERIES[key]||indicator.unit!=="percent YoY"||indicator.revisionStatus!=="current-api-vintage"||indicator.changeType!=="monthly-year-on-year-index-growth"||!/^\d{4}-\d{2}$/.test(indicator.reportingPeriod)||indicator.history.length!==12||!finite(indicator.currentRawValue)||!finite(indicator.comparableRawValue)||indicator.comparableRawValue<=0||indicator.comparisonPeriod!==shiftPeriod(indicator.reportingPeriod,-12)||Math.abs(indicator.calculation.calculatedValue-(indicator.currentRawValue/indicator.comparableRawValue-1)*100)>1e-9||Math.abs(indicator.calculation.calculatedValue-indicator.value)>0.25)throw new Error("Invalid IIP calculation");
    }
    for (const point of indicator.history) { if(!point||!point.reportingPeriod||!(point.value===null||finite(point.value)))throw new Error("Invalid infrastructure history point"); }
    for (let i=1;i<indicator.history.length;i+=1) { if (String(indicator.history[i-1].reportingPeriod) >= String(indicator.history[i].reportingPeriod)) throw new Error("Infrastructure history is not chronological"); if(/^\d{4}-\d{2}$/.test(indicator.history[i].reportingPeriod)&&shiftPeriod(indicator.history[i-1].reportingPeriod,1)!==indicator.history[i].reportingPeriod)throw new Error("Infrastructure monthly history is nonconsecutive"); }
  }
  return true;
}
function mergeStored(stored, outcomes, timestamps) {
  if(!validTimestamp(timestamps?.verifiedAt))throw new Error("Invalid merge timestamp");
  const indicators = { ...unavailableIndicators() };
  for(const [id,indicator] of Object.entries(stored?.indicators||{}))if(indicator?.observationStatus!=="unavailable")indicators[id]=indicator;
  for (const [id, outcome] of Object.entries(outcomes)) {
    if(!["unionCapitalExpenditure",...Object.keys(IIP_SERIES)].includes(id))throw new Error(`Unexpected infrastructure outcome ${id}`);
    if (outcome.ok) {
      const oldPeriod = id==="unionCapitalExpenditure"?indicators[id]?.reportingPeriodEnd:indicators[id]?.reportingPeriod, newPeriod = id==="unionCapitalExpenditure"?outcome.value.reportingPeriodEnd:outcome.value.reportingPeriod;
      if (oldPeriod && /^\d{4}-\d{2}$/.test(oldPeriod) && /^\d{4}-\d{2}$/.test(newPeriod) && newPeriod < oldPeriod) throw new Error(`Older ${id} release rejected`);
      if (oldPeriod && /^\d{4}-\d{2}-\d{2}$/.test(oldPeriod) && /^\d{4}-\d{2}-\d{2}$/.test(newPeriod) && newPeriod < oldPeriod) throw new Error(`Older ${id} release rejected`);
      indicators[id] = outcome.value.dataStatus==="last-known-good"?outcome.value:{...outcome.value,dataStatus:"current",statusDisclosure:null};
    } else if (!indicators[id]||indicators[id].observationStatus==="unavailable") throw new Error(`No last-known-good ${id} data`);
    else indicators[id]={...indicators[id],dataStatus:"last-known-good",statusDisclosure:"Official source refresh unavailable; retained the last validated observation."};
  }
  const dataset = { schemaVersion: 1, sectorId: "infrastructure-capex", status: Object.values(indicators).some(item=>item.observationStatus === "unavailable") ? "partially-live" : "live", generatedAt: timestamps.verifiedAt, indicators };
  validateDataset(dataset);
  if (stored && JSON.stringify(scrub(stored)) === JSON.stringify(scrub(dataset))) return { dataset: stored, changed: false, failures: Object.entries(outcomes).filter(([,v])=>!v.ok).map(([id,v])=>({id,error:v.error})) };
  return { dataset, changed: true, failures: Object.entries(outcomes).filter(([,v])=>!v.ok).map(([id,v])=>({id,error:v.error})) };
}
async function collect(timestamps) {
  const body = JSON.stringify({ page_no:1, page_size:50, search_term:"IIP", sort_field:"published_year", sort_order:"DESC", from_date:"", to_date:"", lang:"en" });
  const mospiHosts=["api.mospi.gov.in","www.mospi.gov.in","mospi.gov.in"];
  const iipPromise = Promise.all([requestOfficial(IIP_URL,{accept:"application/json",maxBytes:4*1024*1024,allowedHosts:mospiHosts}), requestOfficial(RELEASE_URL,{accept:"application/json",body,maxBytes:2*1024*1024,allowedHosts:mospiHosts})]).then(([raw, releases])=>{
    const payload=JSON.parse(raw), latest=[...payload.data].filter(row=>Object.values(IIP_SERIES).some(x=>x.category===row.category)).map(row=>period(Number(row.year),row.month)).sort().at(-1);
    const metadata=releaseMetadata(JSON.parse(releases),latest); return {payload,metadata};
  });
  const cgaHosts=["cga.nic.in","www.cga.nic.in"];
  const capexPromise = requestOfficial(fiscal.URLS.cgaHome,{accept:"text/html",maxBytes:2*1024*1024,allowedHosts:cgaHosts}).then(async home=>{const discovery=fiscal.discoverLatestCga(home),response=await requestOfficial(discovery.accountUrl,{accept:"text/html",maxBytes:512*1024,allowedHosts:cgaHosts,returnResponse:true}),dataset=fiscal.parseCgaAccount(response.text,{sourceUrl:discovery.accountUrl,month:discovery.month,year:discovery.year,publicationDate:headerDate(response.headers),verifiedAt:timestamps.verifiedAt});return capexIndicator(dataset,timestamps);});
  const [iip, capex] = await Promise.allSettled([iipPromise,capexPromise]);
  const outcomes = {};
  for (const id of Object.keys(IIP_SERIES)) { if(iip.status!=="fulfilled")outcomes[id]={ok:false,error:String(iip.reason?.message||iip.reason)};else try{outcomes[id]={ok:true,value:parseIipSeries(iip.value.payload,iip.value.metadata,timestamps,id)};}catch(error){outcomes[id]={ok:false,error:String(error.message||error)};} }
  outcomes.unionCapitalExpenditure = capex.status === "fulfilled" ? {ok:true,value:capex.value} : {ok:false,error:String(capex.reason?.message || capex.reason || "unknown CGA failure")};
  return outcomes;
}
function atomicWrite(file, data, fsImpl=fs) { const temporary=`${file}.tmp-${process.pid}`;try{fsImpl.writeFileSync(temporary,`${JSON.stringify(data,null,2)}\n`,"utf8");fsImpl.renameSync(temporary,file);}catch(error){try{if(fsImpl.existsSync(temporary))fsImpl.unlinkSync(temporary);}catch{}throw error;} }

module.exports = { IIP_URL, IIP_SERIES, INDICATOR_IDS, officialUrl, validateRedirect, requestOfficial, period, strictNumber, shiftPeriod, chartSegments, releaseMetadata, parseIipSeries, parseIip, capexIndicator, unavailableIndicators, validateDataset, mergeStored, collect, atomicWrite };
