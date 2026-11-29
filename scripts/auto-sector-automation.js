"use strict";

const fs = require("node:fs");
const pdfParse = require("pdf-parse");

const FADA_ORIGIN = "https://www.fada.in";
const ARCHIVE_URL = `${FADA_ORIGIN}/press-release-list.php`;
const TIMEOUT_MS = 20_000;
const MAX_HTML_BYTES = 750_000;
const MAX_PDF_BYTES = 8_000_000;
const MAX_ARCHIVE_PAGES = 10;
const CATEGORIES = {
  passengerVehicles: { label: "Passenger vehicles", row: "PV" },
  twoWheelers: { label: "Two-wheelers", row: "2W" },
  threeWheelers: { label: "Three-wheelers", row: "3W" },
  commercialVehicles: { label: "Commercial vehicles", row: "CV" },
  tractors: { label: "Tractors", row: "TRAC" },
  totalVehicleRetail: { label: "Total vehicle retail", row: "Total" },
};
const MONTHS = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };

function officialFadaUrl(value) {
  const url = new URL(value, FADA_ORIGIN);
  if (url.protocol !== "https:" || !["fada.in", "www.fada.in"].includes(url.hostname.toLowerCase())) throw new Error("Source is not an official fada.in HTTPS URL");
  return url.href;
}

function parseNumber(value, label) {
  if (value === null || value === undefined || String(value).trim() === "") throw new Error(`${label} is blank`);
  const parsed = Number(String(value).replace(/,/g, "").replace(/−/g, "-").replace(/%/g, "").trim());
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${label} must be a non-negative finite number`);
  return parsed;
}

function parseSigned(value, label) {
  if (value === null || value === undefined || String(value).trim() === "") throw new Error(`${label} is blank`);
  const parsed = Number(String(value).replace(/,/g, "").replace(/[−–]/g, "-").replace(/[+%]/g, "").trim());
  if (!Number.isFinite(parsed)) throw new Error(`${label} is not finite`);
  return parsed;
}

function period(monthName, yearValue) {
  const month = MONTHS[String(monthName).toLowerCase()];
  let year = Number(yearValue);
  if (year < 100) year += 2000;
  if (!month || !Number.isInteger(year) || year < 2020 || year > 2100) throw new Error(`Reporting month is malformed (${monthName} ${yearValue})`);
  return `${year}-${String(month).padStart(2, "0")}`;
}

function publicationDate(text) {
  const match = text.slice(0, 8000).match(/(\d{1,2})\s*(?:st|nd|rd|th)?\s+([A-Za-z]+)\s*[’']?\s*(\d{2,4})/i);
  const selected = match && MONTHS[match[2].toLowerCase()] ? match : [...text.slice(0, 8000).matchAll(/(\d{1,2})\s*(?:st|nd|rd|th)?\s+([A-Za-z]+)\s*[^\dA-Za-z]*\s*(\d{2,4})/gi)]
    .find((candidate) => MONTHS[candidate[2].toLowerCase()]);
  if (!selected) throw new Error("Publication date is missing");
  return `${period(selected[2], selected[3])}-${String(selected[1]).padStart(2, "0")}`;
}

function calculateChange(current, comparison) {
  if (!Number.isFinite(current) || !Number.isFinite(comparison) || comparison <= 0) throw new Error("Comparison denominator is invalid");
  return (current / comparison - 1) * 100;
}

function closeEnough(calculated, reported, tolerance = 0.06) {
  return Math.abs(calculated - reported) <= tolerance;
}

function deriveEvPenetration(evRegistrations, totalRegistrations, evPeriod, totalPeriod) {
  const ev = parseNumber(evRegistrations, "EV registrations");
  const total = parseNumber(totalRegistrations, "total registrations");
  if (evPeriod !== totalPeriod) throw new Error("EV numerator and denominator periods differ");
  if (total <= 0 || ev > total) throw new Error("EV denominator is invalid");
  return ev / total * 100;
}

function monthlySection(text) {
  const matches = [...text.matchAll(/All India Vehicle Retail Data for\s+([A-Za-z]+)\s*[’']?\s*(\d{2,4})/gi)];
  const monthlyMatches = matches.filter((match) => MONTHS[match[1].toLowerCase()]);
  if (!monthlyMatches.length) throw new Error("Monthly FADA retail table is missing");
  const match = monthlyMatches.at(-1);
  const start = match.index;
  const end = text.indexOf("Source: FADA Research", start);
  if (end < 0) throw new Error("Monthly FADA table terminator is missing");
  return { table: text.slice(start, end), reportingPeriod: period(match[1], match[2]) };
}

function parseRow(table, row, reportingPeriod) {
  const escaped = row.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = table.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s+([\\d,]+)\\s+([\\d,]+)\\s+([\\d,]+)\\s+([+\\-−–]?[\\d.]+)%\\s+([+\\-−–]?[\\d.]+)%`, "im"));
  if (!match) throw new Error(`${row} monthly row is missing or structurally changed`);
  const current = parseNumber(match[1], `${row} current registrations`);
  const previousMonth = parseNumber(match[2], `${row} previous-month registrations`);
  const previousYear = parseNumber(match[3], `${row} previous-year registrations`);
  const reportedMom = parseSigned(match[4], `${row} reported MoM`);
  const reportedYoy = parseSigned(match[5], `${row} reported YoY`);
  const mom = calculateChange(current, previousMonth);
  const yoy = calculateChange(current, previousYear);
  if (!closeEnough(mom, reportedMom) || !closeEnough(yoy, reportedYoy)) throw new Error(`${row} reported changes do not reconcile`);
  return { reportingPeriod, registrations: current, previousMonthRegistrations: previousMonth, previousYearRegistrations: previousYear, momChange: mom, yoyChange: yoy, reportedMomChange: reportedMom, reportedYoyChange: reportedYoy };
}

function disclaimer(text, reportingPeriod) {
  const start = text.indexOf("Disclaimer:");
  if (start < 0) throw new Error("FADA coverage disclaimer is missing");
  const endMarker = text.indexOf("----- End of Press Release", start);
  const value = text.slice(start, endMarker > start ? endMarker : start + 2400).replace(/\s+/g, " ").trim().slice(0, 2400);
  if (!/Vehicle\s+Retail\s+Data/i.test(value) || !/RTO/i.test(value)) throw new Error("FADA disclaimer does not identify registration coverage");
  if (!reportingPeriod) throw new Error("Disclaimer period cannot be validated");
  return value;
}

function parseReleaseText(text, sourceUrl) {
  const url = officialFadaUrl(sourceUrl);
  if (!/FEDERATION OF AUTOMOBILE DEALERS ASSOCIATIONS/i.test(text) || !/FADA Releases?/i.test(text)) throw new Error("Document identity is not an official FADA release");
  const { table, reportingPeriod } = monthlySection(text);
  if (/\bYTD\b|Festive|Navratri/i.test(table.slice(0, 220))) throw new Error("Monthly and cumulative periods are mixed");
  const categories = {};
  for (const [key, definition] of Object.entries(CATEGORIES)) categories[key] = parseRow(table, definition.row, reportingPeriod);
  return { reportingPeriod, publicationDate: publicationDate(text), sourceUrl: url, coverageDisclaimer: disclaimer(text, reportingPeriod), categories };
}

function discoverReleaseUrls(htmlPages) {
  const urls = [];
  for (const html of htmlPages) {
    for (const match of html.matchAll(/href=["']([^"']+\.pdf)["']/gi)) {
      const decoded = match[1].replace(/&amp;/g, "&");
      if (!/(?:Vehicle[\s_%'-]*Retail[\s_%'-]*Data|Press[\s_%'-]*Release[\s_%'-]*Oct[\s_%'-]*26)/i.test(decoded)) continue;
      if (/Festive|Navratri/i.test(decoded) && !/October[\s_%'-]*2025/i.test(decoded)) continue;
      urls.push(officialFadaUrl(decoded));
    }
  }
  return [...new Set(urls)];
}

function historyFromReleases(releases) {
  const byPeriod = new Map();
  for (const release of releases) {
    const existing = byPeriod.get(release.reportingPeriod);
    if (existing && JSON.stringify(existing.categories) !== JSON.stringify(release.categories)) throw new Error("Conflicting duplicate automobile reporting month");
    byPeriod.set(release.reportingPeriod, release);
  }
  return [...byPeriod.values()].sort((a, b) => a.reportingPeriod.localeCompare(b.reportingPeriod));
}

function shiftPeriod(reportingPeriod, offset) {
  const match = /^(\d{4})-(\d{2})$/.exec(reportingPeriod);
  if (!match) throw new Error("Reporting month is malformed");
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function buildHistorySlots(releases, latestPeriod, count = 12) {
  const byPeriod = new Map(releases.map((release) => [release.reportingPeriod, release]));
  const slots = [];
  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    const reportingPeriod = shiftPeriod(latestPeriod, offset);
    const direct = byPeriod.get(reportingPeriod);
    if (direct) {
      slots.push(direct);
      continue;
    }
    const following = byPeriod.get(shiftPeriod(reportingPeriod, 1));
    if (following) {
      slots.push({
        reportingPeriod,
        available: true,
        comparableOnly: true,
        publicationDate: following.publicationDate,
        sourceUrl: following.sourceUrl,
        categories: Object.fromEntries(Object.keys(CATEGORIES).map((key) => [key, {
          registrations: following.categories[key].previousMonthRegistrations,
        }])),
      });
      continue;
    }
    slots.push({ reportingPeriod, available: false });
  }
  return slots;
}

function validateMonthlySlots(slots) {
  if (!Array.isArray(slots) || !slots.length) throw new Error("Monthly history is empty");
  for (let index = 1; index < slots.length; index += 1) {
    if (slots[index].reportingPeriod !== shiftPeriod(slots[index - 1].reportingPeriod, 1)) {
      throw new Error("Monthly history is nonconsecutive");
    }
  }
  return true;
}

function chartSegments(slots) {
  const segments = [];
  let current = [];
  for (const slot of slots) {
    if (slot.available === true && Number.isFinite(slot.registrations)) {
      current.push(slot);
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length) segments.push(current);
  return segments;
}

function buildDataset(releases, timestamps, existing = null) {
  const releasesByPeriod = historyFromReleases(releases);
  if (!releasesByPeriod.length) {
    if (existing?.status === "live") return { dataset: existing, changed: false };
    throw new Error("No validated monthly FADA releases are available");
  }
  const latest = releasesByPeriod.at(-1);
  if (existing?.currentPeriod && latest.reportingPeriod < existing.currentPeriod) return { dataset: existing, changed: false };
  const history = buildHistorySlots(releasesByPeriod, latest.reportingPeriod);
  validateMonthlySlots(history);
  const categoryHistory = {};
  for (const [key, definition] of Object.entries(CATEGORIES)) {
    const currentRaw = latest.categories[key];
    const previousMonthPeriod = shiftPeriod(latest.reportingPeriod, -1);
    const previousYearPeriod = shiftPeriod(latest.reportingPeriod, -12);
    const previousMonthRelease = releasesByPeriod.find((release) => release.reportingPeriod === previousMonthPeriod);
    const previousYearRelease = releasesByPeriod.find((release) => release.reportingPeriod === previousYearPeriod);
    const current = {
      category: key,
      reportingPeriod: latest.reportingPeriod,
      registrations: currentRaw.registrations,
      publicationDate: latest.publicationDate,
      sourceUrl: latest.sourceUrl,
      fetchedAt: timestamps.fetchedAt,
      verifiedAt: timestamps.verifiedAt,
    };
    const previousMonthComparable = {
      category: key,
      reportingPeriod: previousMonthPeriod,
      registrations: currentRaw.previousMonthRegistrations,
      sourceUrl: latest.sourceUrl,
      basis: "comparison-column-in-current-release",
      directReleaseRegistrations: previousMonthRelease?.categories[key].registrations ?? null,
      directReleaseSourceUrl: previousMonthRelease?.sourceUrl ?? null,
      reconcilesWithDirectRelease: previousMonthRelease ? previousMonthRelease.categories[key].registrations === currentRaw.previousMonthRegistrations : null,
    };
    const previousYearComparable = {
      category: key,
      reportingPeriod: previousYearPeriod,
      registrations: currentRaw.previousYearRegistrations,
      sourceUrl: latest.sourceUrl,
      basis: "comparison-column-in-current-release",
      directReleaseRegistrations: previousYearRelease?.categories[key].registrations ?? null,
      directReleaseSourceUrl: previousYearRelease?.sourceUrl ?? null,
      reconcilesWithDirectRelease: previousYearRelease ? previousYearRelease.categories[key].registrations === currentRaw.previousYearRegistrations : null,
    };
    const momChange = calculateChange(current.registrations, previousMonthComparable.registrations);
    const yoyChange = calculateChange(current.registrations, previousYearComparable.registrations);
    categoryHistory[key] = {
      name: definition.label,
      unit: "registrations",
      classification: "official",
      current,
      previousMonthComparable,
      previousYearComparable,
      momChange,
      yoyChange,
      reportedMomChange: currentRaw.reportedMomChange,
      reportedYoyChange: currentRaw.reportedYoyChange,
      history: history.map((release) => release.available === false ? {
        reportingPeriod: release.reportingPeriod,
        available: false,
        registrations: null,
        status: "unavailable",
      } : {
        reportingPeriod: release.reportingPeriod,
        available: true,
        registrations: release.categories[key].registrations,
        momChange: release.comparableOnly ? null : release.categories[key].momChange,
        yoyChange: release.comparableOnly ? null : release.categories[key].yoyChange,
        status: release.comparableOnly ? "official-comparable" : "official",
        publicationDate: release.publicationDate,
        sourceUrl: release.sourceUrl,
      }),
    };
  }
  const dataset = {
    schemaVersion: 1,
    sectorId: "automobiles",
    status: "live",
    currentPeriod: latest.reportingPeriod,
    publicationDate: latest.publicationDate,
    fetchedAt: timestamps.fetchedAt,
    verifiedAt: timestamps.verifiedAt,
    sourceName: "Federation of Automobile Dealers Associations — VAHAN vehicle retail data",
    sourceUrl: latest.sourceUrl,
    coverageDisclaimer: latest.coverageDisclaimer,
    categories: categoryHistory,
    evPenetration: { name: "Overall EV penetration", unit: "percent", classification: "derived", status: "unavailable", reason: "The monthly FADA release does not publish an exact same-period overall EV registration numerator." },
  };
  const comparable = (value) => JSON.stringify(value, (key, item) => ["fetchedAt", "verifiedAt"].includes(key) ? undefined : item);
  if (existing && comparable(existing) === comparable(dataset)) return { dataset: existing, changed: false };
  return { dataset, changed: true };
}

async function fetchBounded(url, maxBytes, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: { "user-agent": "PeakAndPanicData/1.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`FADA request failed (${response.status})`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > maxBytes) throw new Error("FADA response size is invalid");
  return buffer;
}

async function collect(fetchImpl = fetch, pdfImpl = pdfParse) {
  const pages = [];
  for (let page = 1; page <= MAX_ARCHIVE_PAGES; page += 1) pages.push((await fetchBounded(`${ARCHIVE_URL}?page=${page}`, MAX_HTML_BYTES, fetchImpl)).toString("utf8"));
  const urls = discoverReleaseUrls(pages);
  const settled = await Promise.allSettled(urls.map(async (url) => parseReleaseText((await pdfImpl(await fetchBounded(url, MAX_PDF_BYTES, fetchImpl))).text, url)));
  settled.forEach((item, index) => {
    if (item.status === "rejected") console.warn(`FADA release skipped: ${new URL(urls[index]).pathname.split("/").at(-1)} — ${item.reason.message}`);
  });
  return settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
}

function atomicWrite(file, data, fsImpl = fs) {
  const temporary = `${file}.tmp-${process.pid}`;
  fsImpl.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  fsImpl.renameSync(temporary, file);
}

module.exports = { CATEGORIES, officialFadaUrl, parseNumber, parseSigned, period, publicationDate, calculateChange, closeEnough, deriveEvPenetration, monthlySection, parseRow, disclaimer, parseReleaseText, discoverReleaseUrls, historyFromReleases, shiftPeriod, buildHistorySlots, validateMonthlySlots, chartSegments, buildDataset, fetchBounded, collect, atomicWrite };

