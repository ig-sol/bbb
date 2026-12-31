export type DrawTool = 'pen' | 'arrow' | 'rect' | 'ellipse';
export type AnnotationTool = DrawTool | 'eraser';

/** Normalized [x, y] point in [0, 1] relative to the rendered video content box. */
export type PointTuple = [number, number];

export interface AnnotationShape {
  id: string;
  tool: DrawTool;
  color: string;
  /** Stroke thickness as a ratio of min(renderedWidth, renderedHeight). */
  widthRatio: number;
  points: PointTuple[];
}

export interface ShapeEntryPayload {
  v: 1;
  kind: 'shape';
  streamId: string;
  shape: AnnotationShape;
}

export interface DraftEntryPayload {
  v: 1;
  kind: 'draft';
  streamId: string;
  shape: AnnotationShape | null;
}

export type AnnotationPayload = ShapeEntryPayload | DraftEntryPayload;

export const DATA_CHANNEL_NAME = 'screenshare-annotation';
export const DATA_SUBCHANNEL_NAME = 'default';
export const PROTOCOL_VERSION = 1 as const;
export const MAX_POINTS_PER_SHAPE = 250;
export const MIN_WIDTH_RATIO = 0.001;
export const MAX_WIDTH_RATIO = 0.04;

export const COLOR_PALETTE: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: '#ef4444', label: 'Đỏ' },
  { hex: '#facc15', label: 'Vàng' },
  { hex: '#22c55e', label: 'Xanh lá' },
  { hex: '#3b82f6', label: 'Xanh dương' },
  { hex: '#ffffff', label: 'Trắng' },
  { hex: '#111827', label: 'Đen' },
];

export const THICKNESS_OPTIONS: ReadonlyArray<{ ratio: number; label: string; dotPx: number }> = [
  { ratio: 0.003, label: 'Mỏng', dotPx: 6 },
  { ratio: 0.0055, label: 'Vừa', dotPx: 10 },
  { ratio: 0.0095, label: 'Dày', dotPx: 14 },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_DRAW_TOOLS: ReadonlySet<string> = new Set<DrawTool>(['pen', 'arrow', 'rect', 'ellipse']);

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function roundCoord(value: number): number {
  return Math.round(clamp01(value) * 10000) / 10000;
}

export function clampWidthRatio(value: number): number {
  if (!Number.isFinite(value)) return 0.0055;
  if (value < MIN_WIDTH_RATIO) return MIN_WIDTH_RATIO;
  if (value > MAX_WIDTH_RATIO) return MAX_WIDTH_RATIO;
  return Math.round(value * 100000) / 100000;
}

export function sanitizeColor(color: unknown): string {
  if (typeof color === 'string' && HEX_COLOR_RE.test(color)) {
    return color.toLowerCase();
  }
  return '#ef4444';
}

export function parsePointTuple(raw: unknown): PointTuple | null {
  if (!Array.isArray(raw) || raw.length !== 2) return null;
  const [x, y] = raw;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return [roundCoord(x), roundCoord(y)];
}

export function parseAnnotationShape(raw: unknown): AnnotationShape | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.length === 0 || record.id.length > 80) {
    return null;
  }
  if (typeof record.tool !== 'string' || !VALID_DRAW_TOOLS.has(record.tool)) {
    return null;
  }
  if (!Array.isArray(record.points) || record.points.length === 0 || record.points.length > MAX_POINTS_PER_SHAPE) {
    return null;
  }

  const points: PointTuple[] = [];
  for (let i = 0; i < record.points.length; i += 1) {
    const pt = parsePointTuple(record.points[i]);
    if (!pt) return null;
    points.push(pt);
  }

  const tool = record.tool as DrawTool;
  if (tool !== 'pen' && points.length !== 2) {
    return null;
  }

  return {
    id: record.id,
    tool,
    color: sanitizeColor(record.color),
    widthRatio: clampWidthRatio(typeof record.widthRatio === 'number' ? record.widthRatio : 0.0055),
    points,
  };
}

export function parseAnnotationPayload(raw: unknown): AnnotationPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (record.v !== PROTOCOL_VERSION) return null;
  if (typeof record.streamId !== 'string' || record.streamId.length === 0 || record.streamId.length > 200) {
    return null;
  }

  if (record.kind === 'shape') {
    const shape = parseAnnotationShape(record.shape);
    if (!shape) return null;
    return {
      v: PROTOCOL_VERSION,
      kind: 'shape',
      streamId: record.streamId,
      shape,
    };
  }

  if (record.kind === 'draft') {
    if (record.shape === null) {
      return {
        v: PROTOCOL_VERSION,
        kind: 'draft',
        streamId: record.streamId,
        shape: null,
      };
    }
    const shape = parseAnnotationShape(record.shape);
    if (!shape) return null;
    return {
      v: PROTOCOL_VERSION,
      kind: 'draft',
      streamId: record.streamId,
      shape,
    };
  }

  return null;
}

export function createShapeId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `s_${Date.now().toString(36)}_${rand}`;
}
