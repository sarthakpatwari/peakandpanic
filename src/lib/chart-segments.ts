export interface ChartPoint { label: string; value: number | null | undefined; kind?: "actual" | "projection"; detail?: string }

export function observedSegments<T extends ChartPoint>(points: T[]) {
  const segments: Array<Array<T & { index: number; value: number }>> = [];
  let current: Array<T & { index: number; value: number }> = [];
  let previousKind: ChartPoint["kind"];
  points.forEach((point, index) => {
    if (typeof point.value !== "number" || !Number.isFinite(point.value)) {
      if (current.length) segments.push(current);
      current = [];
      previousKind = undefined;
      return;
    }
    if (current.length && point.kind !== previousKind) {
      segments.push(current);
      current = [];
    }
    current.push({ ...point, index, value: point.value });
    previousKind = point.kind;
  });
  if (current.length) segments.push(current);
  return segments;
}
