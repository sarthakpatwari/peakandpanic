import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

type PrivateStatus = { connected: boolean; fresh: boolean; latestTradingDate?: string; checkedAt?: string };
const PRIVATE_FILE = path.join(process.cwd(), "momentum-sector-data.json");
const MAX_AGE_MS = 96 * 60 * 60 * 1000;

// Upstox's API usage policy does not permit redisplaying its market data to site visitors.
// The approval switch cannot bypass that provider restriction; a separately licensed
// display source and contract are required before publishing a watchlist.
export async function getPrivateMomentumStatus(now = new Date()): Promise<PrivateStatus> {
  try {
    const data: unknown = JSON.parse(await readFile(PRIVATE_FILE, "utf8"));
    if (!data || typeof data !== "object") return { connected: false, fresh: false };
    const item = data as Record<string, unknown>;
    if (item.schemaVersion !== 1 || item.sourceProvider !== "Upstox" || item.stale !== false ||
        typeof item.latestTradingDate !== "string" || typeof item.generatedAt !== "string" ||
        !Array.isArray(item.results) || !Array.isArray(item.screenConditions) || item.screenConditions.length !== 9 ||
        typeof item.passedCount !== "number" || item.passedCount !== item.results.length ||
        typeof item.universeCount !== "number" || item.universeCount <= 0 ||
        item.results.some((result: unknown) => !result || typeof result !== "object" ||
          (result as Record<string, unknown>).passed !== true ||
          !Array.isArray((result as Record<string, unknown>).conditions) ||
          !(result as { conditions: unknown[] }).conditions.every(Boolean))) return { connected: false, fresh: false };
    const generated = Date.parse(item.generatedAt);
    const trading = Date.parse(`${item.latestTradingDate}T00:00:00Z`);
    const fresh = Number.isFinite(generated) && Number.isFinite(trading) && generated <= now.getTime() &&
      now.getTime() - generated <= MAX_AGE_MS && trading <= now.getTime() && now.getTime() - trading <= MAX_AGE_MS;
    return { connected: true, fresh, latestTradingDate: item.latestTradingDate, checkedAt: item.generatedAt };
  } catch {
    return { connected: false, fresh: false };
  }
}

export function publicDisplayApproved() {
  return process.env.MOMENTUM_PUBLIC_DISPLAY_APPROVED === "true";
}

export function mayDisplayProvider(provider: string) {
  return publicDisplayApproved() && provider !== "Upstox";
}
