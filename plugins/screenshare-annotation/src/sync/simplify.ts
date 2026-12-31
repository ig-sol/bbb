import { MAX_POINTS_PER_SHAPE, PointTuple, roundCoord } from './protocol';

export const DEFAULT_MIN_POINT_DIST = 0.003;
export const DEFAULT_RDP_EPSILON = 0.002;

function sqDist(a: PointTuple, b: PointTuple): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function perpendicularDistance(point: PointTuple, start: PointTuple, end: PointTuple): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.sqrt(sqDist(point, start));
  }
  const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lenSq));
  const projX = start[0] + t * dx;
  const projY = start[1] + t * dy;
  return Math.hypot(point[0] - projX, point[1] - projY);
}

/**
 * Appends a normalized point if it is at least `minDistance` away from the previous point.
 */
export function appendPointIfFarEnough(
  points: PointTuple[],
  next: PointTuple,
  minDistance = DEFAULT_MIN_POINT_DIST,
): PointTuple[] {
  const normalized: PointTuple = [roundCoord(next[0]), roundCoord(next[1])];
  if (points.length === 0) {
    return [normalized];
  }
  const last = points[points.length - 1];
  if (sqDist(last, normalized) < minDistance * minDistance) {
    return points;
  }
  return [...points, normalized];
}

function rdpRecursive(points: PointTuple[], startIdx: number, endIdx: number, epsilon: number, keep: Uint8Array): void {
  if (endIdx <= startIdx + 1) return;

  let maxDist = -1;
  let maxIndex = startIdx;

  for (let i = startIdx + 1; i < endIdx; i += 1) {
    const dist = perpendicularDistance(points[i], points[startIdx], points[endIdx]);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }

  if (maxDist > epsilon) {
    keep[maxIndex] = 1;
    rdpRecursive(points, startIdx, maxIndex, epsilon, keep);
    rdpRecursive(points, maxIndex, endIdx, epsilon, keep);
  }
}

/**
 * Downsamples a polyline using Ramer-Douglas-Peucker and enforces `maxPoints`.
 */
export function simplifyPolyline(
  points: PointTuple[],
  epsilon = DEFAULT_RDP_EPSILON,
  maxPoints = MAX_POINTS_PER_SHAPE,
): PointTuple[] {
  if (points.length <= 2) {
    return points.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
  }

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  rdpRecursive(points, 0, points.length - 1, epsilon, keep);

  let result: PointTuple[] = [];
  for (let i = 0; i < points.length; i += 1) {
    if (keep[i]) {
      result.push([roundCoord(points[i][0]), roundCoord(points[i][1])]);
    }
  }

  if (result.length > maxPoints && maxPoints >= 2) {
    const sampled: PointTuple[] = [];
    const step = (result.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i += 1) {
      const idx = i === maxPoints - 1 ? result.length - 1 : Math.round(i * step);
      sampled.push(result[idx]);
    }
    result = sampled;
  }

  return result;
}

/**
 * Splits a very long polyline into overlapping chunks (1-point overlap so strokes stay seamless)
 * each bounded by `maxPoints`.
 */
export function chunkPolyline(
  points: PointTuple[],
  maxPoints = MAX_POINTS_PER_SHAPE,
): PointTuple[][] {
  if (points.length <= maxPoints || maxPoints < 2) {
    return points.length > 0 ? [points] : [];
  }
  const chunks: PointTuple[][] = [];
  const step = maxPoints - 1;
  for (let i = 0; i < points.length - 1; i += step) {
    const end = Math.min(points.length, i + maxPoints);
    chunks.push(points.slice(i, end));
    if (end === points.length) break;
  }
  return chunks;
}
