import { observedSegments, type ChartPoint } from "@/lib/chart-segments";

export default function LineChart({ points, label }: { points: ChartPoint[]; label: string }) {
  const segments = observedSegments(points);
  const valid = segments.flat();
  if (valid.length < 2) return <div className="market-chart-empty">Chart unavailable</div>;
  const values = valid.map((point) => point.value); const low = Math.min(...values); const high = Math.max(...values); const padding = Math.max((high - low) * 0.2, 0.25); const min = low - padding; const max = high + padding;
  const coordinate = (point: (typeof valid)[number]) => ({ ...point, x: 70 + point.index * (830 / Math.max(1, points.length - 1)), y: 200 - ((point.value - min) / (max - min)) * 150 });
  const hasProjection = valid.some((point) => point.kind === "projection");
  return <div className="chart-shell">{hasProjection && <p className="chart-key"><span>Observed / derived</span><span>RBI projection (dashed)</span></p>}<svg viewBox="0 0 970 240" role="img" aria-label={`${label}. Missing observations are not connected; RBI projections use dashed lines.`} preserveAspectRatio="none">
    {[50, 125, 200].map((y) => <line key={y} x1="55" x2="930" y1={y} y2={y} stroke="rgba(58,119,153,.18)" />)}
    {segments.map((segment, index) => segment.length > 1 && <polyline key={index} points={segment.map((point) => { const { x, y } = coordinate(point); return `${x},${y}`; }).join(" ")} fill="none" stroke="#087cac" strokeWidth="3" strokeDasharray={segment[0].kind === "projection" ? "7 5" : undefined} vectorEffect="non-scaling-stroke" />)}
    {valid.map((rawPoint) => { const point = coordinate(rawPoint); return <g key={`${point.label}-${point.index}`}><title>{`${point.label}: ${point.value.toFixed(2)}%${point.kind === "projection" ? " · RBI projection" : ""}${point.detail ? ` · ${point.detail}` : ""}`}</title><circle cx={point.x} cy={point.y} r="5" fill="#f5fbff" stroke="#087cac" strokeWidth="2" vectorEffect="non-scaling-stroke" /><text x={point.x} y={Math.max(18, point.y - 14)} textAnchor="middle" fill="#173c55" fontSize="13" fontWeight="600">{point.value.toFixed(2)}%</text></g>; })}
  </svg></div>;
}
