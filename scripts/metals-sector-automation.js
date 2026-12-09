"use strict";

const fs = require("node:fs");
const https = require("node:https");
const pdf = require("pdf-parse");

const INDEX_URL = "https://steel.gov.in/monthly-summary";
const IDS = ["crudeSteelProduction", "finishedSteelConsumption", "finishedSteelExports", "finishedSteelImports"];
const MONTHS = { january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,september:9,october:10,november:11,december:12 };

function finite(value) { return typeof value === "number" && Number.isFinite(value); }
function validDate(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)); }
function validTime(value) { return typeof value === "string" && !Number.isNaN(Date.parse(value)); }
function officialUrl(value) { try { const url = new URL(value); return url.protocol === "https:" && ["steel.gov.in", "www.steel.gov.in"].includes(url.hostname); } catch { return false; } }
function monthPeriod(name, year) { const month = MONTHS[String(name).toLowerCase()]; if (!month || !Number.isInteger(year)) throw new Error("Invalid steel reporting period"); return `${year}-${String(month).padStart(2, "0")}`; }
function shiftPeriod(value, offset) { const [year,month] = value.split("-").map(Number); const date = new Date(Date.UTC(year, month - 1 + offset, 1)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}`; }
function number(value) { if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value.trim())) return null; const parsed = Number(value); return finite(parsed) ? parsed : null; }
function textOf(html) { return String(html).replace(/<script\b[\s\S]*?<\/script>/gi," ").replace(/<style\b[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim(); }

function discoverLatest(html) {
  const candidates = [];
  for (const match of String(html).matchAll(/<a\b[^>]*href=["']([^"']+\.pdf)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = textOf(match[2]);
    const dated = title.match(/Monthly (?:Economic )?Report[^A-Za-z]*(?:for the month of|for the Month of|-)?\s*([A-Za-z]+)[, ]+\s*(20\d{2})/i);
    if (!dated || !MONTHS[dated[1].toLowerCase()]) continue;
    const sourceUrl = new URL(match[1].replace(/&amp;/g,"&"), INDEX_URL).href;
    if (!officialUrl(sourceUrl)) throw new Error("Steel report link left official host");
    candidates.push({ title, sourceUrl, releasePeriod: monthPeriod(dated[1], Number(dated[2])) });
  }
  if (!candidates.length) throw new Error("No official monthly steel report discovered");
  candidates.sort((a,b) => a.releasePeriod.localeCompare(b.releasePeriod));
  const latestPeriod = candidates.at(-1).releasePeriod;
  const latest = [...new Map(candidates.filter((item) => item.releasePeriod === latestPeriod).map((item) => [item.sourceUrl,item])).values()];
  if (latest.length !== 1) throw new Error("Conflicting latest monthly steel reports");
  return latest[0];
}

function request(url, { maxBytes = 2 * 1024 * 1024, redirects = 0 } = {}) {
  if (!officialUrl(url)) return Promise.reject(new Error("Request URL is outside Ministry of Steel"));
  if (redirects > 4) return Promise.reject(new Error("Too many official redirects"));
  return new Promise((resolve,reject) => {
    const req = https.get(url,{headers:{"User-Agent":"PeakAndPanicData/1.0","Accept":"text/html,application/pdf"},timeout:30000},(response) => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume(); const next = new URL(response.headers.location,url).href;
        if (!officialUrl(next)) { reject(new Error("Redirect left Ministry of Steel")); return; }
        request(next,{maxBytes,redirects:redirects+1}).then(resolve,reject); return;
      }
      if (response.statusCode < 200 || response.statusCode >= 300) { response.resume(); reject(new Error(`Official source returned HTTP ${response.statusCode}`)); return; }
      let size=0; const chunks=[]; response.on("data",(chunk)=>{size+=chunk.length;if(size>maxBytes)req.destroy(new Error("Official response exceeds size limit"));else chunks.push(chunk);}); response.on("end",()=>resolve({body:Buffer.concat(chunks),headers:response.headers}));
    });
    req.on("timeout",()=>req.destroy(new Error("Official source request timed out"))); req.on("error",reject);
  });
}

function point(id,label,value,unit,period,comparison,change,changeType,metadata,timestamps,history) {
  return { id,label,value,unit,reportingPeriod:period,comparisonPeriod:comparison,change,changeType,frequency:"monthly release",coverage:id === "finishedSteelConsumption" ? "financial-year-to-date" : "month",revisionStatus:"provisional",publicationDate:metadata.publicationDate,sourceUpdatedAt:metadata.sourceUpdatedAt,verifiedAt:timestamps.verifiedAt,sourceName:"Ministry of Steel — Monthly Economic Report",sourceUrl:metadata.sourceUrl,dataStatus:"current",statusDisclosure:null,history };
}

function parseReport(rawText, metadata, timestamps) {
  if (!officialUrl(metadata?.sourceUrl) || !/^\d{4}-\d{2}$/.test(metadata?.releasePeriod) || !validTime(timestamps?.verifiedAt)) throw new Error("Invalid steel report provenance");
  const text = String(rawText).replace(/[’]/g,"'").replace(/\s+/g," ");
  const outcomes = {};
  try {
    const match = text.match(/Production of Crude Steel \(Production in Mt\)[\s\S]{0,800}?India\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/i);
    if (!match) throw new Error("India crude-steel row unavailable");
    const [priorYear,priorMonth,current,reportedYoy,reportedMom] = match.slice(1).map(number); if ([priorYear,priorMonth,current].some((value)=>value===null||value<0)||[reportedYoy,reportedMom].some((value)=>value===null)) throw new Error("Invalid crude-steel values");
    const periodMatch = text.match(/India's crude steel production stood at[\s\S]{0,300}?\bin\s+([A-Za-z]+)\s+(20\d{2})/i); if (!periodMatch) throw new Error("Crude-steel period unavailable"); const period=monthPeriod(periodMatch[1],Number(periodMatch[2]));
    const mom=(current/priorMonth-1)*100,yoy=(current/priorYear-1)*100;if(Math.abs(mom-reportedMom)>0.15||Math.abs(yoy-reportedYoy)>0.15)throw new Error("Crude-steel changes do not reconcile");
    outcomes.crudeSteelProduction={ok:true,value:point("crudeSteelProduction","India crude steel production",current,"million tonnes",period,shiftPeriod(period,-1),mom,"month-on-month",metadata,timestamps,[{reportingPeriod:shiftPeriod(period,-12),value:priorYear,status:"official-comparable"},{reportingPeriod:shiftPeriod(period,-1),value:priorMonth,status:"official-comparable"},{reportingPeriod:period,value:current,status:"provisional"}])};
  } catch(error) { outcomes.crudeSteelProduction={ok:false,error:String(error.message||error)}; }
  for (const [id,label] of [["finishedSteelExports","Finished steel exports"],["finishedSteelImports","Finished steel imports"]]) {
    try {
      const row = new RegExp(`${id.endsWith("Exports")?"Exports":"Imports"} \\(Mt\\)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(-?\\d+(?:\\.\\d+)?)\\s+(-?\\d+(?:\\.\\d+)?)`,"i").exec(text);
      if(!row)throw new Error(`${label} row unavailable`);const [priorYear,priorMonth,current,reportedYoy,reportedMom]=row.slice(1).map(number);if([priorYear,priorMonth,current].some((value)=>value===null||value<0)||[reportedYoy,reportedMom].some((value)=>value===null))throw new Error(`Invalid ${label} values`);
      const period=metadata.releasePeriod,mom=(current/priorMonth-1)*100,yoy=(current/priorYear-1)*100;if(Math.abs(mom-reportedMom)>0.15||Math.abs(yoy-reportedYoy)>0.15)throw new Error(`${label} changes do not reconcile`);
      outcomes[id]={ok:true,value:point(id,label,current,"million tonnes",period,shiftPeriod(period,-1),mom,"month-on-month",metadata,timestamps,[{reportingPeriod:shiftPeriod(period,-12),value:priorYear,status:"official-comparable"},{reportingPeriod:shiftPeriod(period,-1),value:priorMonth,status:"official-comparable"},{reportingPeriod:period,value:current,status:"provisional"}])};
    } catch(error){outcomes[id]={ok:false,error:String(error.message||error)};}
  }
  try {
    const row=text.match(/Finished Steel Consumption \(5-6\)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/i);if(!row)throw new Error("Finished-steel consumption row unavailable");const prior=number(row[3]),current=number(row[4]);if(prior===null||current===null||prior<=0||current<0)throw new Error("Invalid steel-consumption values");const yoy=(current/prior-1)*100;
    outcomes.finishedSteelConsumption={ok:true,value:point("finishedSteelConsumption","Finished steel consumption",current,"million tonnes",metadata.releasePeriod,shiftPeriod(metadata.releasePeriod,-12),yoy,"year-on-year cumulative",metadata,timestamps,[{reportingPeriod:shiftPeriod(metadata.releasePeriod,-12),value:prior,status:"official-comparable-ytd"},{reportingPeriod:metadata.releasePeriod,value:current,status:"provisional-ytd"}])};
  } catch(error){outcomes.finishedSteelConsumption={ok:false,error:String(error.message||error)};}
  return outcomes;
}

function unavailable(id,label,reason){return{id,label,value:null,unit:null,reportingPeriod:null,comparisonPeriod:null,change:null,changeType:null,frequency:"monthly release",coverage:null,revisionStatus:null,publicationDate:null,sourceUpdatedAt:null,verifiedAt:null,sourceName:"Ministry of Steel",sourceUrl:INDEX_URL,dataStatus:"unavailable",statusDisclosure:reason,history:[]};}
function validate(dataset){if(!dataset||dataset.schemaVersion!==1||dataset.sectorId!=="metals-mining"||!dataset.indicators||!validTime(dataset.generatedAt))throw new Error("Invalid metals dataset identity");for(const id of IDS){const item=dataset.indicators[id];if(!item||item.id!==id||!officialUrl(item.sourceUrl))throw new Error("Invalid metals indicator identity");if(item.dataStatus==="unavailable"){if(item.value!==null||item.history.length)throw new Error("Unavailable metals indicator contains data");continue;}if(!["current","last-known-good"].includes(item.dataStatus)||!finite(item.value)||item.value<0||!/^\d{4}-\d{2}$/.test(item.reportingPeriod)||!finite(item.change)||!validTime(item.verifiedAt)||!item.history.length)throw new Error("Invalid live metals indicator");for(const history of item.history)if(!/^\d{4}-\d{2}$/.test(history.reportingPeriod)||!finite(history.value)||history.value<0)throw new Error("Invalid metals history");}return true;}
function scrub(value){const copy=JSON.parse(JSON.stringify(value));delete copy.generatedAt;for(const item of Object.values(copy.indicators||{}))delete item.verifiedAt;return copy;}
function mergeStored(stored,outcomes,timestamps){const indicators={};for(const id of IDS){const outcome=outcomes[id],prior=stored?.indicators?.[id];if(outcome?.ok){if(prior?.reportingPeriod&&outcome.value.reportingPeriod<prior.reportingPeriod)throw new Error(`Older ${id} release rejected`);indicators[id]=outcome.value;}else if(prior&&prior.dataStatus!=="unavailable")indicators[id]={...prior,dataStatus:"last-known-good",statusDisclosure:"Official steel refresh unavailable; retained the last validated observation."};else indicators[id]=unavailable(id,{crudeSteelProduction:"India crude steel production",finishedSteelConsumption:"Finished steel consumption",finishedSteelExports:"Finished steel exports",finishedSteelImports:"Finished steel imports"}[id],outcome?.error||"Official observation unavailable");}const dataset={schemaVersion:1,sectorId:"metals-mining",status:Object.values(indicators).every((item)=>item.dataStatus==="current")?"partially-live":"source-limited",generatedAt:timestamps.verifiedAt,indicators};validate(dataset);if(stored&&JSON.stringify(scrub(stored))===JSON.stringify(scrub(dataset)))return{dataset:stored,changed:false,failures:Object.entries(outcomes).filter(([,value])=>!value.ok)};return{dataset,changed:true,failures:Object.entries(outcomes).filter(([,value])=>!value.ok)};}
async function collect(timestamps){const index=await request(INDEX_URL,{maxBytes:2*1024*1024});const metadata=discoverLatest(index.body.toString("utf8"));const report=await request(metadata.sourceUrl,{maxBytes:3*1024*1024});const parsed=await pdf(report.body);const modified=report.headers["last-modified"]?new Date(report.headers["last-modified"]):null;return parseReport(parsed.text,{...metadata,publicationDate:null,sourceUpdatedAt:modified&&!Number.isNaN(modified.valueOf())?modified.toISOString().slice(0,10):null},timestamps);}
function atomicWrite(file,data,fsImpl=fs){const temporary=`${file}.tmp-${process.pid}`;try{fsImpl.writeFileSync(temporary,`${JSON.stringify(data,null,2)}\n`,`utf8`);fsImpl.renameSync(temporary,file);}catch(error){try{if(fsImpl.existsSync(temporary))fsImpl.unlinkSync(temporary);}catch{}throw error;}}
module.exports={INDEX_URL,IDS,officialUrl,discoverLatest,parseReport,validate,mergeStored,collect,atomicWrite,shiftPeriod};
