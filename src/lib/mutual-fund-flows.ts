import data from "../../mutual-fund-flows.json";

export interface FlowObservation {
  month: string;
  total: number;
  equity: number;
  unit: "INR crore";
  sourceUrl: string;
  publicationDate: string | null;
  verifiedAt: string;
  revisionStatus: "not stated" | "provisional" | "revised" | "final";
}

const officialHost = "www.amfiindia.com";

export function validateFlowHistory(input: unknown): FlowObservation[] {
  if (!input || typeof input !== "object" || !Array.isArray((input as { observations?: unknown }).observations)) throw new Error("AMFI history is missing");
  const contract = input as { observations: unknown[]; frequency?: unknown; unit?: unknown; sourceName?: unknown };
  if (contract.frequency !== "monthly" || contract.unit !== "INR crore" || contract.sourceName !== "AMFI monthly note") throw new Error("AMFI contract basis is invalid");
  const observations = contract.observations;
  if (observations.length === 0 || observations.length > 12) throw new Error("AMFI history length is invalid");
  const seen = new Set<string>();
  const validated = observations.map((candidate) => {
    const row = candidate as FlowObservation;
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(row.month) || seen.has(row.month)) throw new Error("AMFI month is invalid or duplicated");
    seen.add(row.month);
    if (!Number.isFinite(row.total) || !Number.isFinite(row.equity) || row.unit !== "INR crore") throw new Error("AMFI flow value or unit is invalid");
    const url = new URL(row.sourceUrl);
    if (url.protocol !== "https:" || url.hostname !== officialHost || !url.pathname.startsWith("/uploads/AMFI_Monthly_Note_")) throw new Error("AMFI source is not allowlisted");
    if (row.publicationDate !== null && !/^20\d{2}-\d{2}-\d{2}$/.test(row.publicationDate)) throw new Error("AMFI publication date is invalid");
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(row.verifiedAt)) throw new Error("AMFI verification date is invalid");
    if (!["not stated", "provisional", "revised", "final"].includes(row.revisionStatus)) throw new Error("AMFI revision status is invalid");
    return row;
  });
  return validated.sort((a, b) => a.month.localeCompare(b.month));
}

export const flowHistory = validateFlowHistory(data);
export const latestFlow = flowHistory.at(-1)!;

export function twelveMonthSlots(history: FlowObservation[]): Array<{ month: string; observation: FlowObservation | null }> {
  const latest = history.at(-1);
  if (!latest) return [];
  const [year, month] = latest.month.split("-").map(Number);
  const byMonth = new Map(history.map((row) => [row.month, row]));
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 12 + index, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    return { month: key, observation: byMonth.get(key) ?? null };
  });
}
