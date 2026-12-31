import { AnnotationShape, PointTuple } from '../sync/protocol';

/**
 * Scales normalized coordinates into isotropic units (height = 1, width = aspectRatio)
 * so eraser hit-testing feels circular regardless of video aspect ratio.
 */
function toIsotropic(p: PointTuple, aspect: number): [number, number] {
  return [p[0] * aspect, p[1]];
}

function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitTestShape(
  shape: AnnotationShape,
  point: PointTuple,
  aspectRatio: number,
  baseTolerance = 0.018,
): boolean {
  const aspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 16 / 9;
  const [px, py] = toIsotropic(point, aspect);
  const tolerance = Math.max(baseTolerance, shape.widthRatio * 1.5);

  if (shape.tool === 'pen') {
    if (shape.points.length === 0) return false;
    if (shape.points.length === 1) {
      const [ax, ay] = toIsotropic(shape.points[0], aspect);
      return Math.hypot(px - ax, py - ay) <= tolerance;
    }
    for (let i = 0; i < shape.points.length - 1; i += 1) {
      const [ax, ay] = toIsotropic(shape.points[i], aspect);
      const [bx, by] = toIsotropic(shape.points[i + 1], aspect);
      if (pointToSegmentDistance(px, py, ax, ay, bx, by) <= tolerance) {
        return true;
      }
    }
    return false;
  }

  if (shape.points.length < 2) return false;
  const [x1, y1] = toIsotropic(shape.points[0], aspect);
  const [x2, y2] = toIsotropic(shape.points[1], aspect);

  if (shape.tool === 'arrow') {
    return pointToSegmentDistance(px, py, x1, y1, x2, y2) <= tolerance * 1.2;
  }

  if (shape.tool === 'rect') {
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);

    const edges: Array<[number, number, number, number]> = [
      [left, top, right, top],
      [right, top, right, bottom],
      [right, bottom, left, bottom],
      [left, bottom, left, top],
    ];
    return edges.some(([ax, ay, bx, by]) => pointToSegmentDistance(px, py, ax, ay, bx, by) <= tolerance);
  }

  if (shape.tool === 'ellipse') {
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    if (rx < 1e-4 && ry < 1e-4) {
      return Math.hypot(px - cx, py - cy) <= tolerance;
    }
    // Sample perimeter into 48 segments for accurate distance even on very eccentric ellipses.
    const segments = 48;
    let prevX = cx + rx;
    let prevY = cy;
    for (let i = 1; i <= segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      const nextX = cx + rx * Math.cos(theta);
      const nextY = cy + ry * Math.sin(theta);
      if (pointToSegmentDistance(px, py, prevX, prevY, nextX, nextY) <= tolerance) {
        return true;
      }
      prevX = nextX;
      prevY = nextY;
    }
    return false;
  }

  return false;
}

/**
 * Finds the top-most (last drawn) shape hit by the given normalized cursor point.
 */
export function findHitShapeIndex(
  shapes: ReadonlyArray<AnnotationShape>,
  point: PointTuple,
  aspectRatio: number,
  baseTolerance = 0.018,
): number {
  for (let i = shapes.length - 1; i >= 0; i -= 1) {
    if (hitTestShape(shapes[i], point, aspectRatio, baseTolerance)) {
      return i;
    }
  }
  return -1;
}
