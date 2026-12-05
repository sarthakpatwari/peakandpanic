#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const zlib = require('zlib');
const { constants } = require('crypto');

const UA = 'PeakAndPanicDataBot/2.0 (+https://github.com/sarthakpatwari/peakandpanic)';
const URLS = Object.freeze({
  rbiHome: 'https://www.rbi.org.in/',
  rbiPolicy: 'https://rbi.org.in/scripts/Annualpolicy.aspx',
  rbiNotifications: 'https://rbi.org.in/scripts/FS_Notification.aspx?fn=2752',
  mospiReleases: 'https://www.mospi.gov.in/api/latest-release/get-web-latest-release-list',
  mospiCalendarLatest: 'https://www.mospi.gov.in/api/documents/get-latest-release-calender',
  mospiCalendarPage: 'https://www.mospi.gov.in/release-calendar',
  cpi: 'https://api.mospi.gov.in/api/cpi/getCPIData?base_year=2024&series=Current&state_code=1&sector_code=3&division_code=0&limit=100',
  cpiRural: 'https://api.mospi.gov.in/api/cpi/getCPIData?base_year=2024&series=Current&state_code=1&sector_code=1&division_code=0&limit=100',
  cpiUrban: 'https://api.mospi.gov.in/api/cpi/getCPIData?base_year=2024&series=Current&state_code=1&sector_code=2&division_code=0&limit=100',
  gdpQuarterly: 'https://api.mospi.gov.in/api/nas/getNASData?base_year=2022-23&series=Current&frequency_code=2&indicator_code=5&limit=100',
  gdpAnnual: 'https://api.mospi.gov.in/api/nas/getNASData?base_year=2022-23&series=Current&frequency_code=1&indicator_code=5&limit=100'
});
const MONTH = { jan:1,january:1,feb:2,february:2,mar:3,march:3,apr:4,april:4,may:5,jun:6,june:6,jul:7,july:7,aug:8,august:8,sep:9,september:9,oct:10,october:10,nov:11,november:11,dec:12,december:12 };
const STANCES = ['neutral', 'accommodative', 'withdrawal_of_accommodation', 'calibrated_tightening'];
const CPI_BASE_YEAR = '2024=100';
const CPI_SERIES = 'Current';
const CPI_SERIES_START = '2026-01';

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function isoDate(y, m, d) { return String(y).padStart(4,'0') + '-' + String(m).padStart(2,'0') + '-' + String(d).padStart(2,'0'); }
function validIsoDate(v) { if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d; }
function validIsoTime(v) { return typeof v === 'string' && !Number.isNaN(Date.parse(v)); }
function finite(v) { return typeof v === 'number' && Number.isFinite(v); }
function strictNumber(value){if(typeof value==='number')return Number.isFinite(value)?value:null;if(typeof value!=='string'||value.trim()===''||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()))return null;const number=Number(value);return Number.isFinite(number)?number:null;}
function tidy(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function textOf(html) {
  return tidy(String(html).replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>|<\/div>|<\/li>|<\/tr>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/&ndash;|&#8211;/gi, '–').replace(/&rsquo;|&#8217;/gi, '’'));
}
function parseNamedDate(raw) {
  const m = tidy(raw).match(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  return m && MONTH[m[1].toLowerCase()] ? isoDate(+m[3], MONTH[m[1].toLowerCase()], +m[2]) : null;
}
function provenance(sourceUrl, publishedAt, fetchedAt, extra) {
  if (!/^https:\/\//.test(sourceUrl) || !validIsoDate(publishedAt) || !validIsoTime(fetchedAt)) throw new Error('Missing or invalid source provenance');
  return Object.assign({ sourceUrl, publishedAt, fetchedAt, verifiedAt: fetchedAt }, extra || {});
}

function unicodeFromHex(hex){
  if(!hex||hex.length%4)return '';
  let out='';
  for(let i=0;i<hex.length;i+=4){
    const first=parseInt(hex.slice(i,i+4),16);
    if(first>=0xD800&&first<=0xDBFF&&i+8<=hex.length){const second=parseInt(hex.slice(i+4,i+8),16);if(second>=0xDC00&&second<=0xDFFF){out+=String.fromCodePoint(0x10000+(first-0xD800)*0x400+second-0xDC00);i+=4;continue;}}
    out+=String.fromCharCode(first);
  }
  return out;
}
function pdfCMap(text){
  const map=new Map();
  for(const block of String(text).matchAll(/beginbfchar([\s\S]*?)endbfchar/g))for(const pair of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g))map.set(pair[1].toUpperCase(),unicodeFromHex(pair[2]));
  for(const block of String(text).matchAll(/beginbfrange([\s\S]*?)endbfrange/g)){
    for(const row of block[1].split(/\r?\n/)){
      const sequential=row.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/);
      const listed=row.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/);
      if(sequential){const start=parseInt(sequential[1],16),end=parseInt(sequential[2],16),base=parseInt(sequential[3],16),width=sequential[1].length,destWidth=sequential[3].length;for(let code=start;code<=end;code++)map.set(code.toString(16).padStart(width,'0').toUpperCase(),unicodeFromHex((base+code-start).toString(16).padStart(destWidth,'0')));}
      else if(listed){const start=parseInt(listed[1],16),end=parseInt(listed[2],16),width=listed[1].length,values=[...listed[3].matchAll(/<([0-9A-Fa-f]+)>/g)].map(x=>x[1]);for(let code=start;code<=end&&code-start<values.length;code++)map.set(code.toString(16).padStart(width,'0').toUpperCase(),unicodeFromHex(values[code-start]));}
    }
  }
  return map;
}
function pdfDecodeHex(hex,map){
  const widths=[...new Set([...map.keys()].map(key=>key.length))].sort((a,b)=>b-a);let out='',position=0;
  while(position<hex.length){let matched=false;for(const width of widths){const key=hex.slice(position,position+width).toUpperCase();if(map.has(key)){out+=map.get(key);position+=width;matched=true;break;}}if(!matched)position+=2;}
  return out;
}
function extractPdfText(buffer){
  if(!Buffer.isBuffer(buffer)||buffer.length<8||buffer.subarray(0,5).toString('ascii')!=='%PDF-')throw new Error('MoSPI calendar is not a PDF');
  const source=buffer.toString('latin1'),objects=new Map();
  for(const match of source.matchAll(/(?:^|\r?\n)(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g)){const id=+match[1],body=match[2],marker=body.indexOf('stream');let stream=null;if(marker>=0){let start=marker+6;if(body[start]==='\r')start++;if(body[start]==='\n')start++;let end=body.lastIndexOf('endstream'),raw=Buffer.from(body.slice(start,end),'latin1');while(raw.length&&(raw[raw.length-1]===10||raw[raw.length-1]===13))raw=raw.subarray(0,-1);try{stream=/\/FlateDecode/.test(body.slice(0,marker))?zlib.inflateSync(raw):raw;}catch(_){stream=null;}}objects.set(id,{body,stream});}
  const cmaps=new Map(),fonts=new Map();
  objects.forEach((object,id)=>{if(object.stream){const text=object.stream.toString('latin1');if(/begincmap/.test(text)){const map=pdfCMap(text);if(map.size)cmaps.set(id,map);}}});
  objects.forEach((object,id)=>{const match=object.body.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);if(match&&cmaps.has(+match[1]))fonts.set(id,cmaps.get(+match[1]));});
  const aliases=new Map();
  objects.forEach(object=>{for(const match of object.body.matchAll(/\/(F\d+)\s+(\d+)\s+\d+\s+R/g)){const map=fonts.get(+match[2]);if(map){if(!aliases.has(match[1]))aliases.set(match[1],[]);if(!aliases.get(match[1]).includes(map))aliases.get(match[1]).push(map);}}});
  const lines=[];
  objects.forEach(object=>{if(!object.stream)return;const content=object.stream.toString('latin1');if(!/\bBT\b/.test(content)||!/(?:Tj|TJ)\b/.test(content))return;let font=null;for(const token of content.matchAll(/\/(F\d+)\s+[\d.]+\s+Tf|\[([\s\S]*?)\]\s*TJ|<([0-9A-Fa-f]+)>\s*Tj|\(([^)]*)\)\s*Tj|\bET\b/g)){if(token[1]){font=token[1];continue}if(token[0]==='ET'){lines.push('\n');continue}const encoded=token[2]?[...token[2].matchAll(/<([0-9A-Fa-f]+)>/g)].map(x=>x[1]).join(''):token[3];if(encoded){const choices=(aliases.get(font)||[]).map(map=>pdfDecodeHex(encoded,map));const decoded=choices.sort((a,b)=>(b.match(/[A-Za-z0-9]/g)||[]).length-(a.match(/[A-Za-z0-9]/g)||[]).length)[0];if(decoded)lines.push(decoded+' ');}else if(token[4])lines.push(token[4]+' ');}});
  const text=tidy(lines.join(' ').replace(/\s*\n\s*/g,'\n'));
  if(text.length<200||!/Advance Release Calendar/i.test(text))throw new Error('MoSPI calendar text could not be verified');
  return text;
}
function parseCalendarDocumentMeta(payload){
  const data=payload&&payload.data;
  if(!data||data.filemime!=='application/pdf'||!/^uploads\/documents\/releaseCalender\/[A-Za-z0-9%_.+() -]+\.pdf$/i.test(data.url||''))throw new Error('Invalid MoSPI calendar document metadata');
  const sourceUrl=new URL(data.url,URLS.mospiCalendarPage).href;
  if(!/^https:\/\/(?:www\.)?mospi\.gov\.in\//i.test(sourceUrl))throw new Error('Calendar document is not on MoSPI');
  const publishedAt=validIsoTime(data.created_at)?data.created_at.slice(0,10):null;
  return {sourceUrl,publishedAt};
}
function parseReleaseSchedules(text,meta,fetchedAt,nowIso){
  if(!meta||!/^https:\/\/(?:www\.)?mospi\.gov\.in\//i.test(meta.sourceUrl||'')||!validIsoTime(fetchedAt))throw new Error('Invalid calendar provenance');
  const normalized=tidy(text).replace(/[ᵗˢⁿʰ]/g,'').replace(/(\d)\s+(st|nd|rd|th)\b/gi,'$1$2');
  const rows=[],monthPattern='Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
  const headers=[...normalized.matchAll(new RegExp('(?:^|\\s)(\\d{1,2})\\s+('+monthPattern+')\\s+(20\\d{2})(?=\\s)','gi'))].filter(match=>+match[1]>=1&&+match[1]<=12);
  headers.forEach((header,index)=>{
    const month=MONTH[header[2].toLowerCase()],year=+header[3],start=header.index+header[0].length,end=index+1<headers.length?headers[index+1].index:normalized.length,segment=normalized.slice(start,end);
    const entryPattern=new RegExp('(\\d{1,2})(?:st|nd|rd|th)\\s+('+monthPattern+')\\s+([\\s\\S]*?)(?=(?:\\d{1,2})(?:st|nd|rd|th)\\s+(?:'+monthPattern+')\\s+|Advance Release Calendar|$)','gi');
    for(const entry of segment.matchAll(entryPattern)){if(MONTH[entry[2].toLowerCase()]!==month)continue;const title=tidy(entry[3]).replace(/\s+(?:Released on|https?:).*$/i,'');if(title)rows.push({date:isoDate(year,month,+entry[1]),title});}
  });
  function select(kind,matcher){
    if(rows.some(row=>!validIsoDate(row.date)))throw new Error('Invalid calendar date');
    const matches=rows.filter(row=>row.date>nowIso.slice(0,10)&&matcher.test(row.title));
    if(!matches.length)return null;matches.sort((a,b)=>a.date.localeCompare(b.date));const firstDate=matches[0].date,same=matches.filter(row=>row.date===firstDate);if(same.length!==1)throw new Error('Ambiguous or duplicate '+kind+' schedule matches');
    const row=same[0],record={indicator:kind==='inflation'?'All India Consumer Price Index (CPI)':'Gross Domestic Product (GDP)',releaseTitle:row.title,nextReleaseDate:row.date,sourceUrl:meta.sourceUrl,verifiedAt:fetchedAt,provenanceStatus:'verified-official-schedule',matchingBasis:kind==='inflation'?'exact CPI calendar title':'GDP title keyword and release classification'};
    if(meta.publishedAt)record.sourcePublishedAt=meta.publishedAt;
    if(kind==='growth'){const quarter=row.title.match(/Quarterly Estimates of GDP for (Q[1-4]),?\s*FY\s*(\d{4}-\d{2})/i),annual=/Advance Estimates|Provisional Estimates|Revised Estimates|Final Estimates/i.test(row.title),annualPeriod=row.title.match(/(?:GDP for|Estimates of GDP for)\s*FY\s*(\d{4}-\d{2})/i);record.releaseType=quarter&&annual?'combined national-accounts release':quarter?'quarterly GDP':'annual GDP';if(quarter&&!annual)record.reportingPeriod=quarter[1].toUpperCase()+' FY'+quarter[2];else if(annualPeriod&&!quarter)record.reportingPeriod='FY'+annualPeriod[1];}
    return record;
  }
  return {inflation:select('inflation',/\bAll India Consumer Price Index\s*\(CPI\)/i),growth:select('growth',/\bGDP\b|Gross Domestic Product/i)};
}

function parseCurrentRates(html) {
  const hits = [...textOf(html).matchAll(/Policy Repo Rate\s*[:|]?\s*([0-9]+(?:\.[0-9]+)?)\s*%/gi)].map(m => +m[1]);
  const unique = [...new Set(hits)];
  if (unique.length !== 1 || unique[0] < 2 || unique[0] > 10) throw new Error('RBI current-rates page did not contain one sensible policy repo rate');
  return unique[0];
}

function parsePolicyLinks(html, baseUrl) {
  const source = String(html);
  const candidates = [];
  const re = /<a\b[^>]*href=["']([^"']*(?:BS_|FS_)PressRelease(?:Display)?\.aspx[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(source))) {
    const context = textOf(source.slice(Math.max(0, m.index - 500), m.index));
    const resolutionAt = context.lastIndexOf('Resolution of the Monetary Policy Committee');
    const otherStatementAt = context.lastIndexOf('Statement on Developmental and Regulatory Policies');
    if (resolutionAt < 0 || otherStatementAt > resolutionAt || !/Full Document/i.test(textOf(m[2]))) continue;
    const resolutionContext = context.slice(resolutionAt);
    const dateMatch = resolutionContext.match(/([A-Za-z]+)\s+\d{1,2}\s+to\s+(\d{1,2}),?\s+(\d{4})/i);
    const publishedAt = dateMatch && MONTH[dateMatch[1].toLowerCase()] ? isoDate(+dateMatch[3], MONTH[dateMatch[1].toLowerCase()], +dateMatch[2]) : null;
    const sourceTitle = tidy((resolutionContext.match(/Resolution of the Monetary Policy Committee(?: \(MPC\))?[^<\n]{0,120}/i) || [])[0]);
    candidates.push({ url: new URL(m[1].replace(/&amp;/g, '&'), baseUrl).toString(), publishedAt, sourceTitle, context });
  }
  return [...new Map(candidates.map(item => [item.url, item])).values()].filter(item=>validIsoDate(item.publishedAt)).sort((a,b) => a.publishedAt.localeCompare(b.publishedAt));
}

function parsePolicyIndex(html, baseUrl) {
  const candidates = parsePolicyLinks(html, baseUrl);
  if (!candidates.length) throw new Error('No official MPC resolution link found');
  const dated = candidates.filter(x => x.publishedAt).sort((a,b) => a.publishedAt.localeCompare(b.publishedAt));
  const latest = dated[dated.length - 1] || candidates[candidates.length - 1];
  if (!latest.publishedAt) throw new Error('Latest MPC resolution is missing a publication date');
  return latest;
}

function parseRepoDecision(html, url, fetchedAt, archiveMeta) {
  const text = textOf(html);
  const dateRaw = text.match(/Date\s*:\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
  const publicationDate = dateRaw && parseNamedDate(dateRaw[1]) || archiveMeta && archiveMeta.publishedAt;
  if (!validIsoDate(publicationDate)) throw new Error('RBI repo decision publication date missing');
  const decisionScope = (text.match(/Monetary Policy Decisions[\s\S]{0,4500}?(?=Growth and Inflation Outlook|The minutes of the MPC|$)/i) || [text])[0];
  const rateHits = [...decisionScope.matchAll(/(?:reduce|increase|keep|maintain)[^.]{0,260}?policy repo rate[^.]{0,120}?(?:to|at)?\s*([0-9]+(?:\.[0-9]+)?)\s*per cent/gi)]
    .map(match => Number(match[1])).filter(value => value >= 2 && value <= 10);
  const rates = [...new Set(rateHits)];
  if (rates.length !== 1) throw new Error('RBI repo decision rate is missing or ambiguous');
  let effectiveDate = null, effectiveDateBasis = null;
  const explicitEffective = decisionScope.match(/(?:with effect from|effective from)\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
  if (explicitEffective) { effectiveDate = parseNamedDate(explicitEffective[1]); effectiveDateBasis = 'explicit-date'; }
  else if (/with immediate effect/i.test(decisionScope)) { effectiveDate = publicationDate; effectiveDateBasis = 'explicit-immediate-effect'; }
  const releaseIdentifier = tidy((text.match(/Press Release\s*:\s*[^\s]+/i) || [])[0]) || null;
  const sourceTitle = archiveMeta && cleanTitle(archiveMeta.sourceTitle) || tidy((text.match(/Monetary Policy Statement[^\n]{0,180}Resolution of the Monetary Policy Committee[^\n]{0,120}/i) || [])[0]) || 'RBI MPC resolution';
  const point = {
    date: publicationDate,
    decisionDate: publicationDate,
    rate: rates[0],
    publicationDate,
    resolutionUrl: url,
    verificationStatus: 'verified',
    sourceTitle,
    provenance: provenance(url, publicationDate, fetchedAt, { sourceTitle })
  };
  if (effectiveDate) Object.assign(point, {effectiveDate, effectiveDateBasis, effectiveDateSourceUrl:url, effectiveDateSourceType:'RBI MPC resolution'});
  if (releaseIdentifier) {
    point.releaseIdentifier = releaseIdentifier;
    point.provenance.releaseIdentifier = releaseIdentifier;
  }
  return point;
}

function parseLafNotificationLinks(html, baseUrl) {
  const source=String(html), found=[];
  const token=/<th\b[^>]*>[\s\S]*?<\/t[hd]>|<a\b[^>]*href\s*=\s*(?:["']([^"']+)["']|([^\s>]+))[^>]*>[\s\S]*?<\/a>/gi;
  let currentDate=null,match;
  while((match=token.exec(source))){
    if(/^<th\b/i.test(match[0])){const parsed=parseNamedDate(textOf(match[0]));if(parsed)currentDate=parsed;continue;}
    const title=tidy(textOf(match[0]));
    if(title.toLowerCase()!=='liquidity adjustment facility - change in rates')continue;
    const href=decodeHtmlAttribute(match[1]||match[2]||'');
    if(!currentDate||!href)continue;
    const url=new URL(href,baseUrl).toString();
    if(!/^https:\/\/(?:www\.)?rbi\.org\.in\//i.test(url))continue;
    found.push({notificationDate:currentDate,url,title:'Liquidity Adjustment Facility - Change in rates'});
  }
  return [...new Map(found.map(item=>[item.url,item])).values()].sort((a,b)=>a.notificationDate.localeCompare(b.notificationDate));
}

function parseLafNotification(html,url,fetchedAt,meta){
  const text=textOf(html),title='Liquidity Adjustment Facility - Change in rates';
  if(!new RegExp(title.replace(/[-/\\^$*+?.()|[\]{}]/g,'\\$&'),'i').test(text))throw new Error('RBI LAF notification title mismatch');
  const notificationDate=meta&&meta.notificationDate;
  if(!validIsoDate(notificationDate))throw new Error('RBI LAF notification date missing');
  const transition=text.match(/\b(reduce|increase)[^.]{0,500}?policy repo rate[^.]{0,220}?from\s+([0-9]+(?:\.[0-9]+)?)\s*per cent\s+to\s+([0-9]+(?:\.[0-9]+)?)\s*per cent/i);
  if(!transition)throw new Error('RBI LAF repo-rate transition missing');
  const direction=transition[1].toLowerCase(),previousRate=Number(transition[2]),newRate=Number(transition[3]);
  if(previousRate<2||previousRate>10||newRate<2||newRate>10||direction!==(newRate<previousRate?'reduce':'increase'))throw new Error('RBI LAF repo-rate transition is inconsistent');
  const scope=transition[0]+' '+text.slice(Math.max(0,transition.index-120),transition.index+transition[0].length+260);
  let effectiveDate=null,effectiveDateBasis=null;
  const explicit=scope.match(/(?:with effect from|effective from)\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
  if(explicit){effectiveDate=parseNamedDate(explicit[1]);effectiveDateBasis='explicit-date';}
  else if(/with immediate effect/i.test(scope)){effectiveDate=notificationDate;effectiveDateBasis='explicit-immediate-effect';}
  const rbiCircularNumber=tidy((text.match(/RBI\/\d{4}-\d{2}\/\d+/i)||[])[0])||null;
  const departmentCircularNumber=tidy((text.match(/FMOD\.[A-Z.]+No\.[^\s<]+/i)||[])[0])||null;
  const result={title,notificationDate,notificationUrl:url,previousRate,newRate,direction,rbiCircularNumber,departmentCircularNumber,department:departmentCircularNumber?'Financial Markets Operation Department':null,provenance:provenance(url,notificationDate,fetchedAt,{sourceTitle:title})};
  if(effectiveDate)Object.assign(result,{effectiveDate,effectiveDateBasis});
  return result;
}

function reconcileRepoNotifications(decisions,notifications){
  const sorted=(decisions||[]).slice().sort((a,b)=>a.decisionDate.localeCompare(b.decisionDate));
  const byDate=new Map(sorted.map((point,index)=>[point.decisionDate,{point,index}]));
  const seen=new Set();
  for(const notification of notifications||[]){
    if(seen.has(notification.notificationUrl))continue;
    seen.add(notification.notificationUrl);
    const match=byDate.get(notification.notificationDate);
    if(!match){
      if(sorted.length&&notification.notificationDate>=sorted[0].decisionDate&&notification.notificationDate<=sorted.at(-1).decisionDate)throw new Error('RBI LAF notification date does not match an MPC decision');
      continue;
    }
    const previous=sorted[match.index-1];
    if(!previous||previous.rate!==notification.previousRate||match.point.rate!==notification.newRate)throw new Error('RBI LAF notification rate transition does not match MPC decisions');
    match.point.lafNotification={sourceUrl:notification.notificationUrl,title:notification.title,notificationDate:notification.notificationDate,previousRate:notification.previousRate,newRate:notification.newRate,direction:notification.direction,rbiCircularNumber:notification.rbiCircularNumber,departmentCircularNumber:notification.departmentCircularNumber,department:notification.department,provenance:notification.provenance};
    if(notification.effectiveDate)Object.assign(match.point,{effectiveDate:notification.effectiveDate,effectiveDateBasis:notification.effectiveDateBasis,effectiveDateSourceUrl:notification.notificationUrl,effectiveDateSourceType:'RBI LAF notification'});
  }
  return sorted;
}

function cleanTitle(value) { return tidy(value).replace(/\s*Full Document\s*$/i, ''); }

function reconstructRepoHistory(decisions) {
  const sorted = (decisions || []).slice().sort((a,b) => a.decisionDate.localeCompare(b.decisionDate));
  const changed = [];
  sorted.forEach(point => {
    if (!changed.length || changed[changed.length - 1].rate !== point.rate) changed.push(point);
  });
  return dedupeHistory(changed);
}

function parseResolution(html, url, fetchedAt) {
  const text = textOf(html);
  const dateRaw = text.match(/Date\s*:\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
  const publishedAt = dateRaw && parseNamedDate(dateRaw[1]);
  if (!publishedAt) throw new Error('MPC resolution publication date missing');
  const rateHits = [...text.matchAll(/(?:increase|reduce|keep)[^.]{0,180}?policy repo rate[^.]{0,100}?([0-9]+(?:\.[0-9]+)?)\s*per cent/gi)].map(m => +m[1]).filter(value => value >= 2 && value <= 10);
  const rates = [...new Set(rateHits)];
  if (rates.length !== 1 || rates[0] < 2 || rates[0] > 10) throw new Error('MPC resolution repo-rate decision is ambiguous');
  const stanceSentence = (text.match(/MPC also decided[^.]{0,220}?stance[^.]*\./i) || [])[0] || '';
  const stanceHits = [
    ['calibrated_tightening', /calibrated tightening/i],
    ['withdrawal_of_accommodation', /withdrawal of accommodation/i],
    ['accommodative', /accommodative/i],
    ['neutral', /neutral/i]
  ].filter(x => x[1].test(stanceSentence));
  if (stanceHits.length !== 1) throw new Error('MPC resolution did not explicitly state one supported policy stance');
  const decisionParagraph = (text.match(/After a detailed assessment[^]*?(?=\s(?:3\.|Growth and Inflation Outlook))/i) || [])[0];
  if (!decisionParagraph || decisionParagraph.length > 1800) throw new Error('Official decision excerpt missing or unbounded');
  const outlookSentence = (text.match(/Looking ahead,[^.]{40,900}\./i) || [])[0];
  const effectiveRaw = text.match(/(?:with effect from|effective from)\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
  const effectiveDate = effectiveRaw ? parseNamedDate(effectiveRaw[1]) : null;
  const gdp = parseQuarterProjections(text, /real GDP growth/i);
  const cpi = parseQuarterProjections(text, /CPI inflation/i);
  return {
    rate: rates[0], decisionDate: publishedAt, effectiveDate, stance: stanceHits[0][0],
    gdpProjections: gdp, cpiProjections: cpi,
    commentary: [tidy(decisionParagraph)].concat(outlookSentence ? [tidy(outlookSentence)] : []),
    provenance: provenance(url, publishedAt, fetchedAt)
  };
}

function parseQuarterProjections(text, marker) {
  const sentences = String(text).split(/(?<=[.!?])\s+/);
  const start = sentences.findIndex(s => marker.test(s) && /project/i.test(s));
  const scope = sentences.slice(Math.max(0, start), start + 3).join(' ');
  const defaultYear = (scope.match(/\bfor\s+(\d{4}-\d{2})\b/i) || [])[1] || '';
  const out = [];
  for (const m of scope.matchAll(/Q([1-4])(?::|\s+)(?:FY\s*)?(\d{4}(?:-\d{2})?)?[^.;]{0,35}?at\s+([0-9]+(?:\.[0-9]+)?)\s*per cent/gi)) {
    const year = m[2] || defaultYear;
    const fy = year ? (year.includes('-') ? year.slice(-2) : String(+year + 1).slice(-2)) : '';
    out.push({ label: 'Q' + m[1] + (fy ? ' FY' + fy : ''), value: +m[3] });
  }
  const unique = new Map(out.map(x => [x.label, x]));
  const values = [...unique.values()];
  if (!values.length || values.some(x => x.value < -5 || x.value > 20)) throw new Error('Quarterly projection parsing failed');
  return values;
}

function parseSchedule(html, sourceUrl, fetchedAt) {
  const text = textOf(html);
  const publishedRaw = text.match(/([A-Za-z]+\s+\d{1,2},?\s+\d{4})\s+Meeting Schedule of the Monetary Policy Committee/i);
  const publishedAt = parseNamedDate((publishedRaw && publishedRaw[1]) || '');
  const meetings = [];
  for (const m of text.matchAll(/([A-Za-z]+)\s+(\d{1,2})(?:\s*(?:-|,|to|and)\s*\d{1,2}){1,3},?\s+(\d{4})/gi)) {
    const month = MONTH[m[1].toLowerCase()];
    const days = [...m[0].matchAll(/\b(\d{1,2})\b/g)].map(x => +x[1]).filter(x => x <= 31);
    if (month && days.length) meetings.push({ announce: isoDate(+m[3], month, days[days.length - 1]) });
  }
  const unique = [...new Map(meetings.map(x => [x.announce, x])).values()].sort((a,b) => a.announce.localeCompare(b.announce));
  if (!publishedAt || unique.length < 4 || unique.some(x => !validIsoDate(x.announce))) throw new Error('Official MPC schedule parsing failed');
  return { meetings: unique, provenance: provenance(sourceUrl, publishedAt, fetchedAt) };
}

function parseReleaseList(payload) {
  if (!payload || !Array.isArray(payload.data)) throw new Error('MoSPI release-list response is malformed');
  return payload.data.map(row => {
    const file = row.file_one && row.file_one.path;
    const sourceUrl=file?new URL(file,'https://www.mospi.gov.in/').toString():null;
    return {title:tidy(row.title),publishedAt:row.published_year,sourceUrl,fileMime:row.file_one&&row.file_one.filemime||null,sourceRecordId:row.id==null?null:String(row.id),fileName:row.file_one&&row.file_one.filename||null};
  }).filter(x=>x.title&&validIsoDate(x.publishedAt)&&/^https:\/\/(?:www\.)?mospi\.gov\.in\//i.test(x.sourceUrl||'')&&x.fileMime==='application/pdf');
}
function mergeReleaseLists(...lists){
  const merged=new Map();
  lists.flat().forEach(item=>{
    if(!item||!item.title||!validIsoDate(item.publishedAt)||!/^https:\/\/(?:www\.)?mospi\.gov\.in\//i.test(item.sourceUrl||''))return;
    const key=item.sourceUrl;
    const existing=merged.get(key);
    if(existing&&(existing.title!==item.title||existing.publishedAt!==item.publishedAt))throw new Error('Conflicting MoSPI release metadata for '+key);
    merged.set(key,item);
  });
  return [...merged.values()];
}
function findRelease(releases, kind, period) {
  const pattern = kind === 'cpi' ? /\bCPI\b|Consumer Price Index/i : /\bGDP\b|Gross Domestic Product/i;
  const words = String(period).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const found = releases.filter(x => pattern.test(x.title) && words.every(w => x.title.toLowerCase().includes(w))).sort((a,b) => a.publishedAt.localeCompare(b.publishedAt)).pop();
  if (!found) throw new Error('No matching official MoSPI ' + kind.toUpperCase() + ' release metadata for ' + period);
  return found;
}
function findGdpRelease(releases, quarter, year) {
  const ordinal = {Q1:'first quarter',Q2:'second quarter',Q3:'third quarter',Q4:'fourth quarter'}[quarter];
  const normalizedYear=String(year).replace(/[–—−/]/g,'-').replace(/\s+/g,'');
  const quarterPattern = new RegExp('\\b'+quarter+'\\b|\\b'+ordinal+'\\b', 'i');
  const candidates=releases.map(item=>{
    const title=tidy(item&&item.title).replace(/[–—−]/g,'-');
    const titleYear=title.replace(/\//g,'-').replace(/\s+/g,'');
    const quarterlyRelease=/quarterly estimates? of (?:gross domestic product|GDP)/i.test(title);
    const priorSupplement=/additional information related to GDP estimates received after release of Q[1-4] estimates/i.test(title);
    return {item,quarterlyRelease,priorSupplement,matches:titleYear.includes(normalizedYear)&&quarterPattern.test(title)};
  }).filter(candidate=>candidate.matches&&(candidate.quarterlyRelease||candidate.priorSupplement));
  const primary=candidates.filter(candidate=>candidate.quarterlyRelease).map(candidate=>candidate.item);
  const fallback=candidates.filter(candidate=>candidate.priorSupplement).map(candidate=>candidate.item);
  const matches=primary.length?primary:fallback;
  const unique=[...new Map(matches.map(item=>[item.sourceUrl,item])).values()];
  if(unique.length>1)throw new Error('Conflicting official MoSPI GDP release metadata for '+quarter+' '+year);
  if(unique.length===1)return unique[0];
  const seriesRelease=releases.filter(item=>/^Press Note on new series of GDP estimates with base year 2022-23$/i.test(item.title))
    .sort((a,b)=>a.publishedAt.localeCompare(b.publishedAt)).pop();
  if(seriesRelease&&quarterEndDate(year,quarter)<=seriesRelease.publishedAt)return seriesRelease;
  throw new Error('No matching official MoSPI GDP release metadata for '+quarter+' '+year);
}
function quarterEndDate(year,quarter){const start=Number(String(year).slice(0,4)),month={Q1:6,Q2:9,Q3:12,Q4:3}[quarter],calendarYear=quarter==='Q4'?start+1:start;return isoDate(calendarYear,month,quarter==='Q1'||quarter==='Q2'?30:31);}
function findAnnualGdpRelease(releases, year) {
  const found = releases.filter(item => /\bGDP\b|Gross Domestic Product/i.test(item.title) && item.title.includes(year) && /annual|provisional estimates/i.test(item.title))
    .sort((a,b) => a.publishedAt.localeCompare(b.publishedAt)).pop();
  if (!found) throw new Error('No matching official MoSPI annual GDP release metadata for '+year);
  return found;
}

function parseCpiRows(payload, sector) {
  if (!payload || !Array.isArray(payload.data)) throw new Error('MoSPI CPI response is malformed');
  const rows = payload.data.filter(r => r.state === 'All India' && r.sector === sector && r.division === 'CPI (General)').map(r => {
    const month = MONTH[String(r.month).toLowerCase()], year = strictNumber(r.year),index=strictNumber(r.index),yoy=strictNumber(r.inflation),period=year&&month?isoDate(year, month, 1).slice(0,7):null;
    const sourceBase=r.base_year==null?'2024':String(r.base_year).replace(/\s+/g,''),baseYear=sourceBase==='2024'||sourceBase==='2024=100'?CPI_BASE_YEAR:null,series=r.series==null?CPI_SERIES:tidy(r.series);
    return { year, month, period, index, yoy, baseYear, series };
  }).filter(r => r.month && Number.isInteger(r.year) && r.period>=CPI_SERIES_START && r.baseYear===CPI_BASE_YEAR && r.series===CPI_SERIES && finite(r.index) && finite(r.yoy) && r.index >= 50 && r.index <= 300 && r.yoy >= -10 && r.yoy <= 30)
    .sort((a,b) => a.period.localeCompare(b.period));
  const periods = new Set();
  rows.forEach(row => { if (periods.has(row.period)) throw new Error('MoSPI CPI response contains duplicate '+sector+' periods'); periods.add(row.period); });
  return rows;
}

function releaseForCpiPeriod(releases, period) {
  const parts = String(period).split('-'), year = +parts[0], month = +parts[1];
  if (!year || month < 1 || month > 12) return null;
  const monthName = new Intl.DateTimeFormat('en', { month:'long', timeZone:'UTC' }).format(new Date(period + '-01T00:00:00Z'));
  try { return findRelease(releases, 'cpi', monthName + ' ' + year); } catch (_) { return null; }
}

function parseCpi(payload, releases, fetchedAt, optionalSectors) {
  const rows = parseCpiRows(payload, 'Combined');
  const latest = rows[rows.length - 1];
  if (!latest || latest.index < 50 || latest.index > 300 || latest.yoy < -10 || latest.yoy > 30) throw new Error('MoSPI CPI values are missing or implausible');
  const release = releaseForCpiPeriod(releases, latest.period);
  if (!release) throw new Error('Latest MoSPI CPI release metadata is unavailable');
  const quarter = new Map();
  rows.forEach(r => {
    const q = r.month <= 3 ? 4 : Math.ceil((r.month - 3) / 3), fy = r.month <= 3 ? r.year : r.year + 1, label='Q'+q+' FY'+String(fy).slice(-2);
    const releaseMeta = releaseForCpiPeriod(releases, r.period);
    if(!quarter.has(label))quarter.set(label,[]);
    quarter.get(label).push(Object.assign({}, r, { releaseMeta }));
  });
  const latestQuarterLabel = rows.length ? (() => { const r=rows[rows.length-1],q=r.month<=3?4:Math.ceil((r.month-3)/3),fy=r.month<=3?r.year:r.year+1;return 'Q'+q+' FY'+String(fy).slice(-2); })() : null;
  const actuals = [...quarter].map(([label,observations]) => {
    if (!observations.every(item => item.releaseMeta)) return null;
    const complete = observations.length === 3;
    if (!complete && label !== latestQuarterLabel) return null;
    const releasesForPoint = observations.map(item => ({ period:item.period, publishedAt:item.releaseMeta.publishedAt, sourceUrl:item.releaseMeta.sourceUrl }));
    return {
      label,
      value:+(observations.reduce((sum,item)=>sum+item.yoy,0)/observations.length).toFixed(2),
      kind:'derived-quarterly-average',
      provenanceStatus:'derived',
      partial:!complete,
      derivation:{
        method:'arithmetic mean of monthly All India Combined CPI YoY observations',
        formula:'sum(monthly YoY values) / observation count',
        observationCount:observations.length,
        expectedObservationCount:3,
        observations:observations.map(item=>({period:item.period,value:item.yoy})),
        sourceUrl:URLS.cpi,
        baseYear:CPI_BASE_YEAR,
        series:CPI_SERIES,
        releases:releasesForPoint
      }
    };
  }).filter(Boolean).slice(-4);
  const monthly = rows.map(row => {
    const releaseMeta = releaseForCpiPeriod(releases, row.period);
    if (!releaseMeta) return null;
    return {
      period:row.period,index:row.index,yoy:row.yoy,geography:'All India',sector:'Combined',measure:'CPI (General)',
      baseYear:CPI_BASE_YEAR,series:CPI_SERIES,provenanceStatus:'verified',
      provenance:provenance(URLS.cpi,releaseMeta.publishedAt,fetchedAt,{publicationUrl:releaseMeta.sourceUrl})
    };
  }).filter(Boolean).slice(-12);
  if (!monthly.length || monthly[monthly.length-1].period !== latest.period) throw new Error('Verified monthly CPI history is unavailable');
  const sectors = {};
  [['rural','Rural',URLS.cpiRural],['urban','Urban',URLS.cpiUrban]].forEach(([key,label,url]) => {
    const sectorPayload=optionalSectors&&optionalSectors[key];
    if (!sectorPayload) return;
    const sectorRows=parseCpiRows(sectorPayload,label),point=sectorRows[sectorRows.length-1];
    if (!point) return;
    const sectorRelease=releaseForCpiPeriod(releases,point.period);
    if (!sectorRelease) return;
    sectors[key]={period:point.period,index:point.index,yoy:point.yoy,geography:'All India',sector:label,measure:'CPI (General)',baseYear:CPI_BASE_YEAR,series:CPI_SERIES,provenanceStatus:'verified',provenance:provenance(url,sectorRelease.publishedAt,fetchedAt,{publicationUrl:sectorRelease.sourceUrl})};
  });
  return {
    index:latest.index,yoy:latest.yoy,period:latest.period,baseYear:CPI_BASE_YEAR,series:CPI_SERIES,
    monthly,sectors,projection:{actuals},
    methodology:{headline:'All India Combined CPI (General)',yoy:'year-on-year percentage change reported by MoSPI',quarterlyAverage:'arithmetic mean of three monthly All India Combined CPI YoY observations',seriesStart:CPI_SERIES_START,compatibility:'Earlier CPI base-year observations are not mixed with the 2024=100 series'},
    provenance:provenance(URLS.cpi,release.publishedAt,fetchedAt,{publicationUrl:release.sourceUrl})
  };
}

function parseGdp(quarterPayload, annualPayload, releases, fetchedAt) {
  const qRows = quarterPayload && Array.isArray(quarterPayload.data) ? quarterPayload.data : null;
  const aRows = annualPayload && Array.isArray(annualPayload.data) ? annualPayload.data : null;
  if (!qRows || !aRows) throw new Error('MoSPI GDP response is malformed');
  const qSource=qRows.filter(r=>r.indicator==='Gross Domestic Product');
  const aSource=aRows.filter(r=>r.indicator==='Gross Domestic Product');
  if(!qSource.length||!aSource.length)throw new Error('MoSPI GDP indicator is missing');
  if(qSource.some(r=>!/^\d{4}-\d{2}$/.test(r.year)||!/^Q[1-4]$/.test(r.quarter)||r.base_year!=='2022-23'||r.series!=='Current'||r.frequency!=='Quarterly'||r.unit!=='₹ Crore'||!finite(+r.constant_price)||!finite(+r.current_price)||+r.constant_price<=0||+r.current_price<=0))throw new Error('MoSPI quarterly GDP classification is invalid');
  if(aSource.some(r=>!/^\d{4}-\d{2}$/.test(r.year)||r.quarter!==null||r.base_year!=='2022-23'||r.series!=='Current'||r.frequency!=='Annual'||r.unit!=='₹ Crore'||!finite(+r.constant_price)||!finite(+r.current_price)||+r.constant_price<=0||+r.current_price<=0))throw new Error('MoSPI annual GDP classification is invalid');
  if(new Set(qSource.map(r=>r.year+'|'+r.quarter)).size!==qSource.length||new Set(aSource.map(r=>r.year)).size!==aSource.length)throw new Error('MoSPI GDP response contains duplicate periods');
  const q = qSource.map(r => ({
    year:r.year, quarter:r.quarter, value:+r.constant_price, nominalValue:+r.current_price, baseYear:r.base_year, series:r.series,
    frequency:r.frequency, revisionStatus:tidy(r.revision)||'Not stated by API', unit:r.unit
  })).sort(comparePeriod);
  const a = aSource.map(r => ({
    year:r.year, value:+r.constant_price, nominalValue:+r.current_price, baseYear:r.base_year, series:r.series,
    frequency:r.frequency, revisionStatus:tidy(r.revision)||'Not stated by API', unit:r.unit
  })).sort((x,y)=>x.year.localeCompare(y.year));
  if (q.length < 2 || a.length < 2) throw new Error('MoSPI GDP observations are incomplete');
  const latestQ=q[q.length-1], previousQ=[...q].reverse().find(x=>x.quarter===latestQ.quarter&&x.year<latestQ.year);
  if(!previousQ) throw new Error('GDP prior-year quarter is missing');
  const growth=+((latestQ.value/previousQ.value-1)*100).toFixed(2);
  if(growth < -20 || growth > 30) throw new Error('GDP quarterly growth is implausible');
  const latestA=a[a.length-1], previousA=a[a.length-2], annualGrowth=+((latestA.value/previousA.value-1)*100).toFixed(2);
  if(annualGrowth < -20 || annualGrowth > 30) throw new Error('GDP annual growth is implausible');
  const release=findGdpRelease(releases,latestQ.quarter,latestQ.year);
  const annualRelease=findAnnualGdpRelease(releases,latestA.year);
  const quarterProvenance=provenance(URLS.gdpQuarterly,release.publishedAt,fetchedAt,{publicationUrl:release.sourceUrl,releaseTitle:release.title});
  const annualProvenance=provenance(URLS.gdpAnnual,annualRelease.publishedAt,fetchedAt,{publicationUrl:annualRelease.sourceUrl,releaseTitle:annualRelease.title});
  const makeGrowth=(current,prior)=>({
    value:+((current/prior-1)*100).toFixed(2),unrounded:(current/prior-1)*100,
    formula:'(current period / comparable previous period - 1) × 100',currentValue:current,previousValue:prior,
    rawUnit:'₹ Crore',displayedUnit:'%'
  });
  const quarterlyHistory=q.map(row=>{
    const prior=[...q].reverse().find(item=>item.quarter===row.quarter&&item.year<row.year);
    if(!prior)return null;
    let pointRelease;
    pointRelease=findGdpRelease(releases,row.quarter,row.year);
    const realGrowth=makeGrowth(row.value,prior.value),nominalGrowth=makeGrowth(row.nominalValue,prior.nominalValue);
    if(realGrowth.value < -20 || realGrowth.value > 30 || nominalGrowth.value < -20 || nominalGrowth.value > 40)throw new Error('GDP quarterly growth is implausible for '+row.quarter+' '+row.year);
    return {
      label:row.quarter+' FY'+row.year.slice(-2),referencePeriod:row.quarter+' FY'+row.year,
      indicatorName:'Gross Domestic Product',indicatorCode:5,kind:'actual',provenanceStatus:'verified',
      baseYear:row.baseYear,series:row.series,frequency:row.frequency,revisionStatus:row.revisionStatus,
      realLevel:+(row.value/100000).toFixed(2),nominalLevel:+(row.nominalValue/100000).toFixed(2),
      previousYearRealLevel:+(prior.value/100000).toFixed(2),previousYearNominalLevel:+(prior.nominalValue/100000).toFixed(2),
      rawRealLevel:row.value,rawNominalLevel:row.nominalValue,rawUnit:row.unit,displayedUnit:'₹ lakh crore',
      realPriceBasis:'Constant prices',nominalPriceBasis:'Current prices',realGrowth,nominalGrowth,
      publicationDate:pointRelease.publishedAt,
      provenance:provenance(URLS.gdpQuarterly,pointRelease.publishedAt,fetchedAt,{publicationUrl:pointRelease.sourceUrl,releaseTitle:pointRelease.title})
    };
  }).filter(Boolean).slice(-8);
  const annualHistory=a.map((row,index)=>{
    if(!index)return null;
    const prior=a[index-1],realGrowth=makeGrowth(row.value,prior.value),nominalGrowth=makeGrowth(row.nominalValue,prior.nominalValue);
    if(realGrowth.value < -20 || realGrowth.value > 30 || nominalGrowth.value < -20 || nominalGrowth.value > 40)return null;
    return {
      label:'FY'+row.year,referencePeriod:'FY'+row.year,indicatorName:'Gross Domestic Product',indicatorCode:5,
      kind:'actual',provenanceStatus:'verified',baseYear:row.baseYear,series:row.series,frequency:row.frequency,
      revisionStatus:row.revisionStatus,realLevel:+(row.value/100000).toFixed(2),nominalLevel:+(row.nominalValue/100000).toFixed(2),
      previousYearRealLevel:+(prior.value/100000).toFixed(2),previousYearNominalLevel:+(prior.nominalValue/100000).toFixed(2),
      rawRealLevel:row.value,rawNominalLevel:row.nominalValue,rawUnit:row.unit,displayedUnit:'₹ lakh crore',
      realPriceBasis:'Constant prices',nominalPriceBasis:'Current prices',realGrowth,nominalGrowth,
      publicationDate:annualRelease.publishedAt,provenance:annualProvenance
    };
  }).filter(Boolean).slice(-8);
  const actuals=quarterlyHistory.map(point=>({
    label:point.label,value:point.realGrowth.value,kind:'actual',provenanceStatus:'verified',
    classification:'constant-price real GDP',baseYear:point.baseYear,series:point.series,frequency:point.frequency,
    revisionStatus:point.revisionStatus,unit:point.rawUnit,publicationDate:point.publicationDate,provenance:point.provenance
  }));
  return {
    fy:{label:'FY'+latestA.year,value:+(latestA.value/100000).toFixed(2),nominalValue:+(latestA.nominalValue/100000).toFixed(2),previousValue:+(previousA.value/100000).toFixed(2),decimals:2,growth:annualGrowth,classification:'constant-price real GDP',baseYear:latestA.baseYear,series:latestA.series,frequency:latestA.frequency,revisionStatus:latestA.revisionStatus,provenance:annualProvenance},
    quarter:{label:latestQ.quarter+' FY'+latestQ.year,value:+(latestQ.value/100000).toFixed(2),nominalValue:+(latestQ.nominalValue/100000).toFixed(2),previousYearValue:+(previousQ.value/100000).toFixed(2),decimals:2,growth,classification:'constant-price real GDP',baseYear:latestQ.baseYear,series:latestQ.series,frequency:latestQ.frequency,revisionStatus:latestQ.revisionStatus,provenance:quarterProvenance},
    unit:'₹ lakh crore',quarterlyHistory,annualHistory,projection:{actuals},
    provenance:quarterProvenance
  };
}
function comparePeriod(x,y){return (x.year+x.quarter).localeCompare(y.year+y.quarter);}

function validatePoint(p, kind) {
  if (!p || !/^Q[1-4] FY\d{2}$/.test(p.label) || !finite(p.value)) throw new Error(kind + ' contains an invalid quarter');
  const range = kind === 'CPI' ? [-10,30] : [-20,30];
  if (p.value < range[0] || p.value > range[1]) throw new Error(kind + ' contains an implausible value');
}
function mergeProjection(oldProjection, actuals, estimates, kind) {
  const actualMap=new Map();
  actuals.forEach(x=>{validatePoint(x,kind);actualMap.set(x.label,x);});
  const estimateMap=new Map();
  estimates.forEach(x=>{
    validatePoint(x,kind);
    const matchingActual=actualMap.get(x.label);
    const completedActual=matchingActual&&(kind!=='CPI'||matchingActual.kind!=='derived-quarterly-average'||matchingActual.partial===false);
    if(!completedActual)estimateMap.set(x.label,x);
  });
  return {actuals:[...actualMap.values()].sort((a,b)=>quarterKey(a.label)-quarterKey(b.label)).slice(-8),estimates:[...estimateMap.values()].sort((a,b)=>quarterKey(a.label)-quarterKey(b.label))};
}
function quarterKey(label){const m=String(label).match(/^Q([1-4]) FY(\d{2})$/);return m?+m[2]*10+(+m[1]):Number.MAX_SAFE_INTEGER;}
function sameObservation(a,b){const strip=x=>JSON.parse(JSON.stringify(x,(key,value)=>(key==='fetchedAt'||key==='verifiedAt')?undefined:value));return JSON.stringify(strip(a))===JSON.stringify(strip(b));}
function retainTimestamp(oldSection,newSection){return sameObservation(oldSection,newSection)&&oldSection&&oldSection.provenance?clone(oldSection):newSection;}
function validReleaseSchedule(record,kind,nowIso){
  if(!record)return false;
  const official=/^https:\/\/(?:www\.)?mospi\.gov\.in\//i.test(record.sourceUrl||''),future=validIsoDate(record.nextReleaseDate)&&record.nextReleaseDate>nowIso.slice(0,10),identity=kind==='inflation'?record.indicator==='All India Consumer Price Index (CPI)':record.indicator==='Gross Domestic Product (GDP)';
  if(!official||!future||!identity||!tidy(record.releaseTitle)||!validIsoTime(record.verifiedAt)||record.provenanceStatus!=='verified-official-schedule'||!tidy(record.matchingBasis))return false;
  if(record.sourcePublishedAt&&(!validIsoDate(record.sourcePublishedAt)||record.sourcePublishedAt>nowIso.slice(0,10)))return false;
  if(kind==='growth'&&!['quarterly GDP','annual GDP','combined national-accounts release'].includes(record.releaseType))return false;
  return !record.reportingPeriod||(kind==='growth'&&/^(?:Q[1-4] FY\d{4}-\d{2}|FY\d{4}-\d{2})$/.test(record.reportingPeriod));
}
function mergeReleaseSchedule(oldRecord,outcome,kind,nowIso){
  const oldValid=validReleaseSchedule(oldRecord,kind,nowIso);
  if(!outcome||!outcome.ok)return oldValid?clone(oldRecord):null;
  if(outcome.value==null)return null;
  if(!validReleaseSchedule(outcome.value,kind,nowIso))throw new Error('Invalid '+kind+' release schedule');
  if(oldValid&&sameObservation(oldRecord,outcome.value))return clone(oldRecord);
  return clone(outcome.value);
}

function sanitizeStoredData(stored) {
  const clean=clone(stored);
  if(clean.repo&&Array.isArray(clean.repo.history))clean.repo.history=clean.repo.history.filter(item=>item&&item.provenance&&item.provenance.sourceUrl&&(item.verificationStatus==='verified'||item.provenanceStatus==='verified')).map(item=>{
    const point=Object.assign({},item,{verificationStatus:'verified'});delete point.provenanceStatus;return point;
  });
  if(clean.gdp&&clean.gdp.projection&&Array.isArray(clean.gdp.projection.actuals))clean.gdp.projection.actuals=clean.gdp.projection.actuals.filter(point=>point&&point.kind==='actual'&&point.provenanceStatus==='verified'&&point.provenance&&point.provenance.sourceUrl);
  if(clean.gdp&&clean.gdp.projection&&Array.isArray(clean.gdp.projection.estimates))clean.gdp.projection.estimates=clean.gdp.projection.estimates.filter(point=>point&&point.kind==='projection'&&point.provenance&&point.provenance.sourceUrl);
  if(clean.cpi&&Array.isArray(clean.cpi.monthly))clean.cpi.monthly=clean.cpi.monthly.filter(point=>point&&point.period>=CPI_SERIES_START&&point.baseYear===CPI_BASE_YEAR&&point.series===CPI_SERIES&&finite(point.index)&&finite(point.yoy));
  if(clean.cpi&&clean.cpi.sectors)Object.keys(clean.cpi.sectors).forEach(key=>{const point=clean.cpi.sectors[key];if(!point||point.period<CPI_SERIES_START||point.baseYear!==CPI_BASE_YEAR||point.series!==CPI_SERIES||!finite(point.index)||!finite(point.yoy))delete clean.cpi.sectors[key];});
  if(clean.cpi&&clean.cpi.projection&&Array.isArray(clean.cpi.projection.actuals))clean.cpi.projection.actuals=clean.cpi.projection.actuals.filter(point=>point&&point.kind==='derived-quarterly-average'&&point.provenanceStatus==='derived'&&point.derivation&&point.derivation.sourceUrl===URLS.cpi&&point.derivation.baseYear===CPI_BASE_YEAR&&point.derivation.series===CPI_SERIES&&Array.isArray(point.derivation.observations)&&point.derivation.observations.every(observation=>observation.period>=CPI_SERIES_START));
  clean.releaseSchedules=clean.releaseSchedules&&typeof clean.releaseSchedules==='object'?clean.releaseSchedules:{};
  return clean;
}

function buildCandidate(stored, sources, fetchedAt) {
  if(!sources||!sources.resolution||!sources.schedule||!sources.gdp||!sources.cpi)throw new Error('Complete source set required');
  return buildMergedCandidate(stored,{
    policy:{ok:true,value:{currentRate:sources.currentRate,resolution:sources.resolution,repoHistory:sources.repoHistory}},
    schedule:{ok:true,value:sources.schedule},
    gdp:{ok:true,value:sources.gdp},
    cpi:{ok:true,value:sources.cpi},
    inflationSchedule:sources.releaseSchedules?{ok:true,value:sources.releaseSchedules.inflation||null}:{ok:false,error:'not supplied'},
    growthSchedule:sources.releaseSchedules?{ok:true,value:sources.releaseSchedules.growth||null}:{ok:false,error:'not supplied'}
  },fetchedAt);
}

function buildMergedCandidate(stored, outcomes, fetchedAt) {
  const next=sanitizeStoredData(stored);
  const combinedRbi=outcomes&&outcomes.rbi;
  const policy=outcomes&&(outcomes.policy||(combinedRbi&&(combinedRbi.ok?{ok:true,value:{currentRate:combinedRbi.value.currentRate,resolution:combinedRbi.value.resolution,repoHistory:combinedRbi.value.repoHistory}}:combinedRbi)));
  const schedule=outcomes&&(outcomes.schedule||(combinedRbi&&(combinedRbi.ok?{ok:true,value:combinedRbi.value.schedule}:combinedRbi)));
  const gdp=outcomes&&outcomes.gdp, cpi=outcomes&&outcomes.cpi;
  if(!policy||!schedule||!gdp||!cpi)throw new Error('Source outcomes are incomplete');

  if(policy.ok){
    const resolution=policy.value.resolution;
    if(resolution.rate !== policy.value.currentRate) throw new Error('RBI current rate disagrees with the latest MPC resolution');
    rejectRegression(next.repo,resolution,'repo');rejectRegression(next.stance,resolution,'stance');rejectRegression(next.commentary,resolution,'commentary');
    const officialHistory=Array.isArray(policy.value.repoHistory)&&policy.value.repoHistory.length?reconstructRepoHistory(policy.value.repoHistory):null;
    let history=officialHistory||((next.repo&&next.repo.history)||[]).slice();
    const latest=history.slice().sort((a,b)=>a.date.localeCompare(b.date)).pop();
    if(!latest||latest.rate!==resolution.rate){
      if(latest&&resolution.decisionDate<=latest.date) throw new Error('Older repo-rate observation cannot replace newer history');
      const observation={date:resolution.decisionDate,decisionDate:resolution.decisionDate,rate:resolution.rate,publicationDate:resolution.provenance.publishedAt,resolutionUrl:resolution.provenance.sourceUrl,verificationStatus:'verified',sourceTitle:resolution.provenance.sourceTitle||'RBI MPC resolution',provenance:resolution.provenance};
      if(validIsoDate(resolution.effectiveDate))observation.effectiveDate=resolution.effectiveDate;
      history.push(observation);
    }
    next.repo=retainTimestamp(next.repo,{history:dedupeHistory(history),source:'RBI MPC resolution',provenance:resolution.provenance});
    next.stance=retainTimestamp(next.stance,{current:resolution.stance,since:resolution.decisionDate,source:'RBI MPC resolution',provenance:resolution.provenance});
    next.commentary=retainTimestamp(next.commentary,{asOf:resolution.decisionDate,source:'RBI MPC resolution',paragraphs:resolution.commentary,provenance:resolution.provenance});
  }
  if(schedule.ok){rejectRegression(next.mpc,schedule.value,'MPC schedule');next.mpc=retainTimestamp(next.mpc,{meetings:schedule.value.meetings,source:'RBI annual MPC schedule',provenance:schedule.value.provenance});}

  if(gdp.ok){
    rejectRegression(next.gdp,gdp.value,'GDP');
    rejectGrowthRevisionRegression(next.gdp,gdp.value);
    const gdpRaw=clone(gdp.value);gdpRaw.source='MoSPI National Accounts Statistics';
    const estimates=policy.ok?policy.value.resolution.gdpProjections.map(x=>Object.assign({},x,{kind:'projection',provenance:policy.value.resolution.provenance})):(next.gdp&&next.gdp.projection&&next.gdp.projection.estimates||[]);
    gdpRaw.projection=mergeProjection(next.gdp&&next.gdp.projection,gdpRaw.projection.actuals,estimates,'GDP');
    next.gdp=retainTimestamp(next.gdp,gdpRaw);
  }
  if(cpi.ok){
    rejectRegression(next.cpi,cpi.value,'CPI');
    const cpiRaw=clone(cpi.value);cpiRaw.source='MoSPI CPI API (All India Combined)';
    cpiRaw.sectors=cpiRaw.sectors||{};
    ['rural','urban'].forEach(key=>{if(!cpiRaw.sectors[key]&&next.cpi&&next.cpi.sectors&&next.cpi.sectors[key])cpiRaw.sectors[key]=clone(next.cpi.sectors[key]);});
    const estimates=policy.ok?policy.value.resolution.cpiProjections.map(x=>Object.assign({},x,{kind:'projection',provenance:policy.value.resolution.provenance})):(next.cpi&&next.cpi.projection&&next.cpi.projection.estimates||[]);
    cpiRaw.projection=mergeProjection(next.cpi&&next.cpi.projection,cpiRaw.projection.actuals,estimates,'CPI');
    next.cpi=retainTimestamp(next.cpi,cpiRaw);
  }
  next.releaseSchedules=next.releaseSchedules||{};
  const inflationSchedule=mergeReleaseSchedule(next.releaseSchedules.inflation,outcomes&&outcomes.inflationSchedule,'inflation',fetchedAt);
  const growthSchedule=mergeReleaseSchedule(next.releaseSchedules.growth,outcomes&&outcomes.growthSchedule,'growth',fetchedAt);
  if(inflationSchedule)next.releaseSchedules.inflation=inflationSchedule;else delete next.releaseSchedules.inflation;
  if(growthSchedule)next.releaseSchedules.growth=growthSchedule;else delete next.releaseSchedules.growth;
  next.schemaVersion=3;
  validateDataset(next,fetchedAt);
  const changed=JSON.stringify(next)!==JSON.stringify(stored);
  if(changed)next.updatedAt=fetchedAt;
  return {changed,data:next};
}
function rejectRegression(oldSection,newSection,label){const oldDate=oldSection&&oldSection.provenance&&oldSection.provenance.publishedAt,newDate=newSection&&newSection.provenance&&newSection.provenance.publishedAt;if(validIsoDate(oldDate)&&validIsoDate(newDate)&&newDate<oldDate)throw new Error(label+' publication regression');}
function revisionRank(value){const text=String(value||'').toLowerCase();if(text.includes('final'))return 6;if(text.includes('second revised'))return 5;if(text.includes('first revised'))return 4;if(text.includes('provisional'))return 3;if(text.includes('second advance'))return 2;if(text.includes('first advance'))return 1;return 0;}
function rejectGrowthRevisionRegression(oldSection,newSection){
  ['quarterlyHistory','annualHistory'].forEach(key=>{
    const oldMap=new Map(((oldSection&&oldSection[key])||[]).map(point=>[point.referencePeriod,point]));
    const nextPoints=((newSection&&newSection[key])||[]),nextPeriods=new Set(nextPoints.map(point=>point.referencePeriod));
    nextPoints.forEach(point=>{const previous=oldMap.get(point.referencePeriod);if(previous&&revisionRank(point.revisionStatus)<revisionRank(previous.revisionStatus))throw new Error('GDP revision regression for '+point.referencePeriod);});
    if(oldMap.size<8)for(const period of oldMap.keys())if(!nextPeriods.has(period))throw new Error('GDP older-period regression for '+period);
  });
}
function dedupeHistory(history){
  const map=new Map();history.forEach(x=>{if(!validIsoDate(x.date)||!finite(x.rate)||x.rate<2||x.rate>10)throw new Error('Invalid repo history');const key=x.date+'|'+x.rate;if(!map.has(key))map.set(key,x);});
  return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function validateGrowthHistory(points,frequency){
  if(!Array.isArray(points)||!points.length)throw new Error('GDP '+frequency.toLowerCase()+' history is missing');
  const seen=new Set();let previousKey=-1;
  points.forEach(point=>{
    const periodOk=frequency==='Quarterly'?/^Q[1-4] FY\d{4}-\d{2}$/.test(point.referencePeriod):/^FY\d{4}-\d{2}$/.test(point.referencePeriod);
    const key=frequency==='Quarterly'?quarterKey(point.label):+point.referencePeriod.slice(2,6)*10;
    if(!periodOk||seen.has(point.referencePeriod)||key<=previousKey)throw new Error('GDP '+frequency.toLowerCase()+' periods are invalid or duplicated');
    seen.add(point.referencePeriod);previousKey=key;
    const real=point.realGrowth,nominal=point.nominalGrowth;
    if(point.indicatorName!=='Gross Domestic Product'||point.indicatorCode!==5||point.kind!=='actual'||point.provenanceStatus!=='verified'||point.baseYear!=='2022-23'||point.series!=='Current'||point.frequency!==frequency||!point.revisionStatus||point.rawUnit!=='₹ Crore'||point.displayedUnit!=='₹ lakh crore'||point.realPriceBasis!=='Constant prices'||point.nominalPriceBasis!=='Current prices')throw new Error('GDP '+frequency.toLowerCase()+' classification is invalid');
    if(!finite(point.realLevel)||point.realLevel<=0||!finite(point.nominalLevel)||point.nominalLevel<=0||!finite(point.previousYearRealLevel)||point.previousYearRealLevel<=0||!finite(point.previousYearNominalLevel)||point.previousYearNominalLevel<=0||!finite(point.rawRealLevel)||point.rawRealLevel<=0||!finite(point.rawNominalLevel)||point.rawNominalLevel<=0)throw new Error('GDP '+frequency.toLowerCase()+' level is invalid');
    [real,nominal].forEach(calculation=>{if(!calculation||!finite(calculation.value)||!finite(calculation.unrounded)||!finite(calculation.currentValue)||calculation.currentValue<=0||!finite(calculation.previousValue)||calculation.previousValue<=0||calculation.formula!=='(current period / comparable previous period - 1) × 100'||calculation.rawUnit!=='₹ Crore'||calculation.displayedUnit!=='%'||Math.abs(calculation.unrounded-(calculation.currentValue/calculation.previousValue-1)*100)>1e-9||calculation.value!==+calculation.unrounded.toFixed(2))throw new Error('GDP growth calculation metadata is invalid');});
    if(point.realLevel!==+(point.rawRealLevel/100000).toFixed(2)||point.nominalLevel!==+(point.rawNominalLevel/100000).toFixed(2)||point.previousYearRealLevel!==+(real.previousValue/100000).toFixed(2)||point.previousYearNominalLevel!==+(nominal.previousValue/100000).toFixed(2)||real.currentValue!==point.rawRealLevel||nominal.currentValue!==point.rawNominalLevel)throw new Error('GDP unit conversion or comparable level is invalid');
    if(real.value < -20||real.value>30||nominal.value < -20||nominal.value>40)throw new Error('GDP growth rate is implausible');
    const p=point.provenance;if(!validIsoDate(point.publicationDate)||!p||p.sourceUrl!==(frequency==='Quarterly'?URLS.gdpQuarterly:URLS.gdpAnnual)||!validIsoDate(p.publishedAt)||!/^https:\/\/(?:www\.)?mospi\.gov\.in\//i.test(p.publicationUrl||''))throw new Error('GDP observation provenance is incomplete');
  });
}
function validateDataset(data, nowIso) {
  if(!data||!data.repo||!data.stance||!data.mpc||!data.gdp||!data.cpi||!data.commentary)throw new Error('Candidate dataset is incomplete');
  dedupeHistory(data.repo.history||[]);
  if(!data.repo.history.length||data.repo.history.some(item=>item.verificationStatus!=='verified'||!item.provenance||!/^https:\/\//.test(item.provenance.sourceUrl)||!validIsoDate(item.provenance.publishedAt)))throw new Error('Repo history verification is incomplete');
  data.repo.history.forEach(item=>{
    if(item.effectiveDate&&(!validIsoDate(item.effectiveDate)||!['explicit-immediate-effect','explicit-date'].includes(item.effectiveDateBasis)||!/^https:\/\/(?:www\.)?rbi\.org\.in\//i.test(item.effectiveDateSourceUrl||'')||!['RBI LAF notification','RBI MPC resolution'].includes(item.effectiveDateSourceType)))throw new Error('Repo effective-date provenance is incomplete');
    if(item.lafNotification){const n=item.lafNotification;if(n.title!=='Liquidity Adjustment Facility - Change in rates'||n.notificationDate!==item.decisionDate||n.newRate!==item.rate||!finite(n.previousRate)||!['reduce','increase'].includes(n.direction)||!/^https:\/\/(?:www\.)?rbi\.org\.in\//i.test(n.sourceUrl||'')||!n.provenance||n.provenance.sourceUrl!==n.sourceUrl)throw new Error('RBI LAF notification provenance is incomplete');}
  });
  if(!STANCES.includes(data.stance.current)||!validIsoDate(data.stance.since))throw new Error('Invalid stance');
  if(!(data.mpc.meetings||[]).length||data.mpc.meetings.some(x=>!validIsoDate(x.announce)))throw new Error('Invalid MPC schedule');
  if(!finite(data.cpi.index)||data.cpi.index<50||data.cpi.index>300||!finite(data.cpi.yoy)||data.cpi.yoy< -10||data.cpi.yoy>30||!/^\d{4}-\d{2}$/.test(data.cpi.period)||data.cpi.period<CPI_SERIES_START||data.cpi.baseYear!==CPI_BASE_YEAR||data.cpi.series!==CPI_SERIES)throw new Error('Invalid CPI actual');
  if(!Array.isArray(data.cpi.monthly)||!data.cpi.monthly.length)throw new Error('CPI monthly history is missing');
  let priorPeriod='';
  data.cpi.monthly.forEach(point=>{if(!point||!/^\d{4}-\d{2}$/.test(point.period)||point.period<CPI_SERIES_START||point.period<=priorPeriod||!finite(point.index)||point.index<50||point.index>300||!finite(point.yoy)||point.yoy< -10||point.yoy>30||point.baseYear!==CPI_BASE_YEAR||point.series!==CPI_SERIES||point.sector!=='Combined'||point.geography!=='All India'||point.provenanceStatus!=='verified'||!point.provenance||point.provenance.sourceUrl!==URLS.cpi||!validIsoDate(point.provenance.publishedAt))throw new Error('Invalid CPI monthly observation');priorPeriod=point.period;});
  if(data.cpi.monthly[data.cpi.monthly.length-1].period!==data.cpi.period)throw new Error('CPI monthly history does not include the current observation');
  Object.entries(data.cpi.sectors||{}).forEach(([key,point])=>{const expected=key==='rural'?['Rural',URLS.cpiRural]:key==='urban'?['Urban',URLS.cpiUrban]:null;if(!expected||!point||!/^\d{4}-\d{2}$/.test(point.period)||point.period<CPI_SERIES_START||!finite(point.index)||point.index<50||point.index>300||!finite(point.yoy)||point.yoy< -10||point.yoy>30||point.baseYear!==CPI_BASE_YEAR||point.series!==CPI_SERIES||point.geography!=='All India'||point.sector!==expected[0]||point.measure!=='CPI (General)'||point.provenanceStatus!=='verified'||!point.provenance||point.provenance.sourceUrl!==expected[1]||!validIsoDate(point.provenance.publishedAt))throw new Error('Invalid CPI sector observation');});
  if(data.gdp.unit!=='₹ lakh crore'||!data.gdp.fy||!finite(data.gdp.fy.value)||data.gdp.fy.value<=0||!finite(data.gdp.fy.nominalValue)||data.gdp.fy.nominalValue<=0||!finite(data.gdp.fy.previousValue)||data.gdp.fy.previousValue<=0||!finite(data.gdp.fy.growth)||data.gdp.fy.growth< -20||data.gdp.fy.growth>30||!data.gdp.quarter||!finite(data.gdp.quarter.value)||data.gdp.quarter.value<=0||!finite(data.gdp.quarter.nominalValue)||data.gdp.quarter.nominalValue<=0||!finite(data.gdp.quarter.previousYearValue)||data.gdp.quarter.previousYearValue<=0||!finite(data.gdp.quarter.growth)||data.gdp.quarter.growth< -20||data.gdp.quarter.growth>30)throw new Error('Invalid GDP actual');
  validateGrowthHistory(data.gdp.quarterlyHistory,'Quarterly');
  validateGrowthHistory(data.gdp.annualHistory,'Annual');
  if(Date.parse(data.cpi.period+'-01T00:00:00Z')>Date.parse(nowIso)||Date.parse(data.repo.history[data.repo.history.length-1].date+'T00:00:00Z')>Date.parse(nowIso))throw new Error('Future-dated actual');
  ['repo','stance','mpc','gdp','cpi','commentary'].forEach(k=>{const p=data[k].provenance;if(!p||!/^https:\/\//.test(p.sourceUrl)||!validIsoDate(p.publishedAt)||!validIsoTime(p.fetchedAt))throw new Error(k+' provenance is incomplete');if(Date.parse(p.publishedAt+'T00:00:00Z')>Date.parse(nowIso))throw new Error(k+' publication is future-dated');});
  [data.gdp.fy,data.gdp.quarter].forEach((point,index)=>{const p=point.provenance;if(!p||!/^https:\/\//.test(p.sourceUrl)||!validIsoDate(p.publishedAt))throw new Error('GDP '+(index?'quarterly':'annual')+' provenance is incomplete');});
  [...(data.gdp.projection.estimates||[]),...(data.cpi.projection.estimates||[])].forEach(point=>{if(point.kind!=='projection'||!point.provenance||!/^https:\/\/(?:www\.)?rbi\.org\.in\//i.test(point.provenance.sourceUrl)||!validIsoDate(point.provenance.publishedAt))throw new Error('Projection provenance is incomplete');});
  (data.gdp.projection.actuals||[]).forEach(point=>{if(point.provenanceStatus!=='verified'||point.kind!=='actual'||point.classification!=='constant-price real GDP'||!point.baseYear||!point.series||!point.frequency||!point.revisionStatus||!point.provenance||!validIsoDate(point.provenance.publishedAt))throw new Error('Verified GDP actual provenance is incomplete');});
  (data.cpi.projection.actuals||[]).forEach(point=>{const d=point.derivation;if(point.kind!=='derived-quarterly-average'||point.provenanceStatus!=='derived'||!d||d.method!=='arithmetic mean of monthly All India Combined CPI YoY observations'||d.formula!=='sum(monthly YoY values) / observation count'||d.sourceUrl!==URLS.cpi||d.baseYear!==CPI_BASE_YEAR||d.series!==CPI_SERIES||d.expectedObservationCount!==3||!Array.isArray(d.observations)||d.observations.length!==d.observationCount||d.observations.some(observation=>observation.period<CPI_SERIES_START||!finite(observation.value))||!Array.isArray(d.releases)||d.releases.length!==d.observationCount||(!point.partial&&d.observationCount!==3))throw new Error('CPI actual derivation metadata is incomplete');});
  const schedules=data.releaseSchedules||{};
  if(schedules.inflation&&!validReleaseSchedule(schedules.inflation,'inflation',nowIso))throw new Error('Inflation release schedule is invalid or expired');
  if(schedules.growth&&!validReleaseSchedule(schedules.growth,'growth',nowIso))throw new Error('Growth release schedule is invalid or expired');
  return true;
}

function macroFromCandidate(existing, data) {
  const out=clone(existing), latest=data.repo.history[data.repo.history.length-1], g=data.gdp.quarter, c=data.cpi;
  delete out.updatedAt;
  out.items=out.items||{};
  const repoDateLabel=validIsoDate(latest.effectiveDate)?'Effective '+latest.effectiveDate:'Decision '+(latest.decisionDate||latest.date);
  out.items.repo={value:latest.rate.toFixed(2)+'%',lines:['Policy repo rate',repoDateLabel],source:'RBI MPC resolution',updatedAt:data.repo.provenance.publishedAt};
  out.items.inflation={value:c.yoy.toFixed(2)+'%',lines:['CPI, YoY','All India Combined',c.period],source:'MoSPI CPI API',updatedAt:c.provenance.publishedAt};
  out.items.growth={value:g.growth.toFixed(2)+'%',lines:['Real GDP growth, YoY',g.label],source:'MoSPI National Accounts Statistics',updatedAt:data.gdp.provenance.publishedAt};
  out.items.fiscal={value:null,lines:['Source unavailable','Update time unavailable'],source:null,updatedAt:null,status:'coming-soon'};
  return out;
}

function atomicWriteMany(entries, hooks) {
  const staged=entries.filter(e=>e.changed).map(e=>({file:e.file,temp:e.file+'.tmp-'+process.pid,content:e.content}));
  try {
    staged.forEach(e=>fs.writeFileSync(e.temp,e.content,{encoding:'utf8',flag:'wx'}));
    if(hooks&&hooks.beforeCommit)hooks.beforeCommit();
    staged.forEach(e=>fs.renameSync(e.temp,e.file));
  } catch(error) {
    staged.forEach(e=>{try{if(fs.existsSync(e.temp))fs.unlinkSync(e.temp);}catch(_){}});
    throw error;
  }
  return staged.length;
}

async function request(url, options) {
  const parsed=new URL(url),body=options&&options.body||null,max=options&&options.maxBytes||5*1024*1024;
  return new Promise((resolve,reject)=>{
    const req=https.request({protocol:parsed.protocol,hostname:parsed.hostname,port:parsed.port||443,path:parsed.pathname+parsed.search,method:(options&&options.method)||(body?'POST':'GET'),headers:Object.assign({'User-Agent':UA,'Accept':options&&options.accept||'*/*'},body?{'Content-Type':options&&options.contentType||'application/json','Content-Length':Buffer.byteLength(body)}:{},options&&options.headers||{}),secureOptions:parsed.hostname==='api.mospi.gov.in'?constants.SSL_OP_LEGACY_SERVER_CONNECT:undefined,timeout:30000},res=>{
      if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();return resolve(request(new URL(res.headers.location,url).toString(),options));}
      let size=0,chunks=[];res.on('data',d=>{size+=d.length;if(size>max){req.destroy(new Error('response exceeds 5 MB'));return;}chunks.push(d);});
      res.on('end',()=>{const buffer=Buffer.concat(chunks),value=options&&options.binary?buffer:buffer.toString('utf8');if(res.statusCode<200||res.statusCode>=300)return reject(new Error('HTTP '+res.statusCode+' from '+url));resolve(options&&options.returnResponse?{text:value,headers:res.headers,statusCode:res.statusCode}:value);});
    });req.on('timeout',()=>req.destroy(new Error('timeout from '+url)));req.on('error',reject);if(body)req.write(body);req.end();
  });
}

async function fetchReleaseSchedules(fetchedAt){
  const meta=parseCalendarDocumentMeta(JSON.parse(await request(URLS.mospiCalendarLatest,{accept:'application/json',maxBytes:256*1024})));
  const pdf=await request(meta.sourceUrl,{accept:'application/pdf',binary:true,maxBytes:2*1024*1024});
  return parseReleaseSchedules(extractPdfText(pdf),meta,fetchedAt,fetchedAt);
}

function decodeHtmlAttribute(value){return String(value||'').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#(d+);/g,(_,n)=>String.fromCharCode(Number(n)));}
function archiveForm(html,year){
  const form=new URLSearchParams();
  for(const match of String(html).matchAll(/<input\b[^>]*type=["']hidden["'][^>]*>/gi)){
    const tag=match[0],name=(tag.match(/\bname=["']([^"']+)["']/i)||[])[1],value=(tag.match(/\bvalue=["']([^"']*)["']/i)||[])[1]||'';
    if(name)form.set(decodeHtmlAttribute(name),decodeHtmlAttribute(value));
  }
  form.set('hdnYear',String(year));form.set('UsrFontCntr$btn','');return form.toString();
}
async function fetchPolicyArchivePages(nowIso){
  const first=await request(URLS.rbiPolicy,{accept:'text/html',returnResponse:true});
  const cookies=(first.headers['set-cookie']||[]).map(value=>value.split(';')[0]).join('; ');
  const date=new Date(nowIso),year=date.getUTCFullYear(),endYear=date.getUTCMonth()>=3?year+1:year;
  const years=[endYear-2,endYear-1,endYear],pages=[];
  for(const archiveYear of years){
    const response=await request(URLS.rbiPolicy,{accept:'text/html',method:'POST',body:archiveForm(first.text,archiveYear),contentType:'application/x-www-form-urlencoded',headers:cookies?{Cookie:cookies}:{}});
    pages.push({archiveYear,html:response});
  }
  return pages;
}

async function fetchRepoNotifications(fetchedAt){
  const indexHtml=await request(URLS.rbiNotifications,{accept:'text/html'});
  const links=parseLafNotificationLinks(indexHtml,URLS.rbiNotifications);
  if(!links.length)throw new Error('No official RBI LAF rate-change notifications discovered');
  return Promise.all(links.map(async meta=>parseLafNotification(await request(meta.url,{accept:'text/html'}),meta.url,fetchedAt,meta)));
}

async function fetchPolicyData(homeHtml,pages,fetchedAt,notifications){
  const links=[...new Map(pages.flatMap(page=>parsePolicyLinks(page.html,URLS.rbiPolicy)).map(item=>[item.url,item])).values()].sort((a,b)=>a.publishedAt.localeCompare(b.publishedAt));
  if(!links.length)throw new Error('No official RBI MPC resolutions discovered across archive years');
  const documents=await Promise.all(links.map(async meta=>({meta,html:await request(meta.url,{accept:'text/html'})})));
  const decisions=reconcileRepoNotifications(documents.map(item=>parseRepoDecision(item.html,item.meta.url,fetchedAt,item.meta)),notifications||[]);
  const latest=documents[documents.length-1];
  const latestArchiveYear=Math.max(...pages.map(page=>page.archiveYear));
  const historyStart=String(latestArchiveYear-2)+'-04-01';
  return {currentRate:parseCurrentRates(homeHtml),resolution:parseResolution(latest.html,latest.meta.url,fetchedAt),repoHistory:reconstructRepoHistory(decisions).filter(point=>point.decisionDate>=historyStart)};
}
async function fetchSources(nowIso) {
  const fetchedAt=nowIso;
  const [home,policyPages,notifications,releasesText,gdpReleasesText,cpiText,cpiRuralText,cpiUrbanText,gdpQText,gdpAText,releaseSchedules]=await Promise.all([
    request(URLS.rbiHome,{accept:'text/html'}),fetchPolicyArchivePages(fetchedAt),fetchRepoNotifications(fetchedAt),
    request(URLS.mospiReleases,{accept:'application/json',body:JSON.stringify({page_no:1,page_size:100,search_term:'',sort_field:'published_year',sort_order:'DESC',from_date:'',to_date:'',lang:'en'})}),
    request(URLS.mospiReleases,{accept:'application/json',body:JSON.stringify({page_no:1,page_size:100,search_term:'GDP',sort_field:'published_year',sort_order:'DESC',from_date:'',to_date:'',lang:'en'})}),
    request(URLS.cpi,{accept:'application/json'}),request(URLS.cpiRural,{accept:'application/json'}),request(URLS.cpiUrban,{accept:'application/json'}),request(URLS.gdpQuarterly,{accept:'application/json'}),request(URLS.gdpAnnual,{accept:'application/json'}),fetchReleaseSchedules(fetchedAt)
  ]);
  const policyData=await fetchPolicyData(home,policyPages,fetchedAt,notifications);
  const releases=parseReleaseList(JSON.parse(releasesText));
  const gdpReleases=mergeReleaseLists(releases,parseReleaseList(JSON.parse(gdpReleasesText)));
  return {fetchedAt,currentRate:policyData.currentRate,resolution:policyData.resolution,repoHistory:policyData.repoHistory,schedule:parseSchedule(policyPages[policyPages.length-1].html,URLS.rbiPolicy,fetchedAt),cpi:parseCpi(JSON.parse(cpiText),releases,fetchedAt,{rural:JSON.parse(cpiRuralText),urban:JSON.parse(cpiUrbanText)}),gdp:parseGdp(JSON.parse(gdpQText),JSON.parse(gdpAText),gdpReleases,fetchedAt),releaseSchedules};
}

async function fetchSourceOutcomes(nowIso) {
  const fetchedAt=nowIso;
  const homePromise=request(URLS.rbiHome,{accept:'text/html'}),policyPagesPromise=fetchPolicyArchivePages(fetchedAt);
  const notificationsPromise=fetchRepoNotifications(fetchedAt);
  const releasesPromise=request(URLS.mospiReleases,{accept:'application/json',body:JSON.stringify({page_no:1,page_size:100,search_term:'',sort_field:'published_year',sort_order:'DESC',from_date:'',to_date:'',lang:'en'})}).then(text=>parseReleaseList(JSON.parse(text)));
  const gdpSearchPromise=request(URLS.mospiReleases,{accept:'application/json',body:JSON.stringify({page_no:1,page_size:100,search_term:'GDP',sort_field:'published_year',sort_order:'DESC',from_date:'',to_date:'',lang:'en'})}).then(text=>parseReleaseList(JSON.parse(text)));
  const gdpReleasesPromise=Promise.all([releasesPromise,gdpSearchPromise]).then(([archive,search])=>mergeReleaseLists(archive,search));
  const releaseSchedulesPromise=fetchReleaseSchedules(fetchedAt);
  const tasks={
    policy:(async()=>{const [home,pages,notificationResult]=await Promise.all([homePromise,policyPagesPromise,notificationsPromise.then(value=>({ok:true,value}),error=>({ok:false,error}))]);return fetchPolicyData(home,pages,fetchedAt,notificationResult.ok?notificationResult.value:[]);})(),
    notifications:notificationsPromise,
    schedule:(async()=>{const pages=await policyPagesPromise;return parseSchedule(pages[pages.length-1].html,URLS.rbiPolicy,fetchedAt);})(),
    cpi:(async()=>{const [text,releases,sectorResults]=await Promise.all([request(URLS.cpi,{accept:'application/json'}),releasesPromise,Promise.allSettled([request(URLS.cpiRural,{accept:'application/json'}),request(URLS.cpiUrban,{accept:'application/json'})])]);const optional={};if(sectorResults[0].status==='fulfilled')optional.rural=JSON.parse(sectorResults[0].value);if(sectorResults[1].status==='fulfilled')optional.urban=JSON.parse(sectorResults[1].value);return parseCpi(JSON.parse(text),releases,fetchedAt,optional);})(),
    gdp:(async()=>{const [q,a,releases]=await Promise.all([request(URLS.gdpQuarterly,{accept:'application/json'}),request(URLS.gdpAnnual,{accept:'application/json'}),gdpReleasesPromise]);return parseGdp(JSON.parse(q),JSON.parse(a),releases,fetchedAt);})(),
    inflationSchedule:releaseSchedulesPromise.then(value=>value.inflation),
    growthSchedule:releaseSchedulesPromise.then(value=>value.growth)
  };
  const names=Object.keys(tasks),settled=await Promise.allSettled(names.map(name=>tasks[name])),out={};
  names.forEach((name,index)=>{const item=settled[index];out[name]=item.status==='fulfilled'?{ok:true,value:item.value}:{ok:false,error:conciseError(item.reason)};});
  return out;
}
function conciseError(error){return tidy(error&&error.message||error||'unknown error').slice(0,300);}

module.exports={URLS,textOf,strictNumber,parseCurrentRates,parsePolicyLinks,parsePolicyIndex,parseRepoDecision,parseLafNotificationLinks,parseLafNotification,reconcileRepoNotifications,reconstructRepoHistory,parseResolution,parseSchedule,parseReleaseList,mergeReleaseLists,findRelease,findGdpRelease,parseCpiRows,parseCpi,parseGdp,parseCalendarDocumentMeta,parseReleaseSchedules,extractPdfText,validReleaseSchedule,mergeReleaseSchedule,mergeProjection,buildCandidate,buildMergedCandidate,validateDataset,macroFromCandidate,atomicWriteMany,fetchSources,fetchSourceOutcomes,fetchReleaseSchedules,request,archiveForm,fetchPolicyArchivePages,fetchRepoNotifications,fetchPolicyData};
