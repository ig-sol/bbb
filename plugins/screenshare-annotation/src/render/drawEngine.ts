import { AnnotationShape } from '../sync/protocol';
import { normalizedToCanvasPx } from '../overlay/videoGeometry';

export function computeStrokePx(widthRatio: number, width: number, height: number): number {
  const base = Math.min(width, height);
  return Math.max(1.5, widthRatio * base);
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: AnnotationShape,
  width: number,
  height: number,
): void {
  if (shape.points.length === 0 || width <= 0 || height <= 0) return;

  const lineWidth = computeStrokePx(shape.widthRatio, width, height);

  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Subtle halo keeps both light (white/yellow) and dark strokes legible on any screen content.
  ctx.shadowColor = shape.color === '#111827' ? 'rgba(255, 255, 255, 0.45)' : 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = Math.max(1.5, lineWidth * 0.35);

  switch (shape.tool) {
    case 'pen':
      drawPen(ctx, shape, width, height, lineWidth);
      break;
    case 'arrow':
      drawArrow(ctx, shape, width, height, lineWidth);
      break;
    case 'rect':
      drawRect(ctx, shape, width, height);
      break;
    case 'ellipse':
      drawEllipse(ctx, shape, width, height);
      break;
  }

  ctx.restore();
}

function drawPen(
  ctx: CanvasRenderingContext2D,
  shape: AnnotationShape,
  width: number,
  height: number,
  lineWidth: number,
): void {
  const pts = shape.points;
  const [x0, y0] = normalizedToCanvasPx(pts[0], width, height);

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(x0, y0, lineWidth * 0.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (pts.length === 2) {
    const [x1, y1] = normalizedToCanvasPx(pts[1], width, height);
    if (Math.hypot(x1 - x0, y1 - y0) < 0.5) {
      ctx.beginPath();
      ctx.arc(x0, y0, lineWidth * 0.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [cx, cy] = normalizedToCanvasPx(pts[i], width, height);
    const [nx, ny] = normalizedToCanvasPx(pts[i + 1], width, height);
    const midX = (cx + nx) / 2;
    const midY = (cy + ny) / 2;
    ctx.quadraticCurveTo(cx, cy, midX, midY);
  }
  const [lastX, lastY] = normalizedToCanvasPx(pts[pts.length - 1], width, height);
  ctx.lineTo(lastX, lastY);
  ctx.stroke();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  shape: AnnotationShape,
  width: number,
  height: number,
  lineWidth: number,
): void {
  if (shape.points.length < 2) return;
  const [x1, y1] = normalizedToCanvasPx(shape.points[0], width, height);
  const [x2, y2] = normalizedToCanvasPx(shape.points[1], width, height);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(length * 0.5, Math.max(12, lineWidth * 4));
  const headAngle = Math.PI / 6;

  // Shorten shaft slightly so stroke cap doesn't poke past the arrow tip.
  const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.65);
  const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.65);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - headAngle),
    y2 - headLen * Math.sin(angle - headAngle),
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + headAngle),
    y2 - headLen * Math.sin(angle + headAngle),
  );
  ctx.closePath();
  ctx.fill();
}

function drawRect(
  ctx: CanvasRenderingContext2D,
  shape: AnnotationShape,
  width: number,
  height: number,
): void {
  if (shape.points.length < 2) return;
  const [x1, y1] = normalizedToCanvasPx(shape.points[0], width, height);
  const [x2, y2] = normalizedToCanvasPx(shape.points[1], width, height);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const w = Math.abs(x2 - x1);
  const h = Math.abs(y2 - y1);
  if (w < 1 && h < 1) return;
  ctx.strokeRect(left, top, w, h);
}

function drawEllipse(
  ctx: CanvasRenderingContext2D,
  shape: AnnotationShape,
  width: number,
  height: number,
): void {
  if (shape.points.length < 2) return;
  const [x1, y1] = normalizedToCanvasPx(shape.points[0], width, height);
  const [x2, y2] = normalizedToCanvasPx(shape.points[1], width, height);
  const rx = Math.abs(x2 - x1) / 2;
  const ry = Math.abs(y2 - y1) / 2;
  if (rx < 0.5 && ry < 0.5) return;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
  ctx.stroke();
}

export function renderAllShapes(
  ctx: CanvasRenderingContext2D,
  shapes: ReadonlyArray<AnnotationShape>,
  draftShape: AnnotationShape | null,
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height);
  for (let i = 0; i < shapes.length; i += 1) {
    drawShape(ctx, shapes[i], width, height);
  }
  if (draftShape) {
    drawShape(ctx, draftShape, width, height);
  }
}
