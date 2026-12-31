import { describe, expect, it } from 'vitest';
import { findHitShapeIndex, hitTestShape } from '../src/render/hitTest';
import { AnnotationShape } from '../src/sync/protocol';

describe('hitTest', () => {
  const aspect = 16 / 9;

  it('hits a pen stroke near its segment and misses far away', () => {
    const pen: AnnotationShape = {
      id: 'p1',
      tool: 'pen',
      color: '#ef4444',
      widthRatio: 0.0055,
      points: [
        [0.1, 0.5],
        [0.5, 0.5],
      ],
    };
    expect(hitTestShape(pen, [0.3, 0.505], aspect)).toBe(true);
    expect(hitTestShape(pen, [0.3, 0.6], aspect)).toBe(false);
  });

  it('hits rectangle perimeter but not empty interior', () => {
    const rect: AnnotationShape = {
      id: 'r1',
      tool: 'rect',
      color: '#3b82f6',
      widthRatio: 0.0055,
      points: [
        [0.2, 0.2],
        [0.8, 0.8],
      ],
    };
    expect(hitTestShape(rect, [0.2, 0.5], aspect)).toBe(true);
    expect(hitTestShape(rect, [0.5, 0.8], aspect)).toBe(true);
    expect(hitTestShape(rect, [0.5, 0.5], aspect)).toBe(false);
  });

  it('hits ellipse perimeter but misses center', () => {
    const ellipse: AnnotationShape = {
      id: 'e1',
      tool: 'ellipse',
      color: '#22c55e',
      widthRatio: 0.0055,
      points: [
        [0.2, 0.2],
        [0.8, 0.8],
      ],
    };
    expect(hitTestShape(ellipse, [0.5, 0.2], aspect)).toBe(true);
    expect(hitTestShape(ellipse, [0.8, 0.5], aspect)).toBe(true);
    expect(hitTestShape(ellipse, [0.5, 0.5], aspect)).toBe(false);
  });

  it('returns the top-most overlapping shape index', () => {
    const bottom: AnnotationShape = {
      id: 'a1',
      tool: 'arrow',
      color: '#ef4444',
      widthRatio: 0.0055,
      points: [
        [0.1, 0.1],
        [0.9, 0.9],
      ],
    };
    const top: AnnotationShape = {
      id: 'a2',
      tool: 'arrow',
      color: '#facc15',
      widthRatio: 0.0055,
      points: [
        [0.1, 0.9],
        [0.9, 0.1],
      ],
    };
    expect(findHitShapeIndex([bottom, top], [0.5, 0.5], aspect)).toBe(1);
    expect(findHitShapeIndex([bottom, top], [0.15, 0.15], aspect)).toBe(0);
    expect(findHitShapeIndex([bottom, top], [0.5, 0.95], aspect)).toBe(-1);
  });
});
