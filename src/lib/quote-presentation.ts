import type { SessionState } from "@/lib/market-calendar";

const CURRENT_WINDOW_MS = 5 * 60 * 1000;

export function quotePresentation(time: number, now: number, session?: SessionState["state"], fromCache = false) {
  const observedAt = time * 1000;
  const recent = Number.isFinite(observedAt) && observedAt <= now + 60_000 && now - observedAt <= CURRENT_WINDOW_MS;
  const current = !fromCache && recent && (session === undefined || session === "open");
  return { current, label: current ? "Recent provider quote" : fromCache ? "Stale · last validated quote" : "Last available provider quote" };
}
