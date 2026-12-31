import { describe, expect, it } from 'vitest';
import {
  MAX_POINTS_PER_SHAPE,
  parseAnnotationPayload,
  sanitizeColor,
} from '../src/sync/protocol';

describe('sync protocol validation', () => {
  it('parses a valid shape payload and rounds/clamps values', () => {
    const parsed = parseAnnotationPayload({
      v: 1,
      kind: 'shape',
      streamId: 'stream-123',
      shape: {
        id: 's_1',
        tool: 'pen',
        color: '#EF4444',
        widthRatio: 0.0055,
        points: [
          [0.123456, -0.2],
          [1.5, 0.5],
        ],
      },
    });
    expect(parsed).toEqual({
      v: 1,
      kind: 'shape',
      streamId: 'stream-123',
      shape: {
        id: 's_1',
        tool: 'pen',
        color: '#ef4444',
        widthRatio: 0.0055,
        points: [
          [0.1235, 0],
          [1, 0.5],
        ],
      },
    });
  });

  it('parses a null draft clearing payload', () => {
    const parsed = parseAnnotationPayload({
      v: 1,
      kind: 'draft',
      streamId: 'stream-abc',
      shape: null,
    });
    expect(parsed).toEqual({
      v: 1,
      kind: 'draft',
      streamId: 'stream-abc',
      shape: null,
    });
  });

  it('rejects unknown versions, missing streamId, invalid tools, and oversized strokes', () => {
    expect(parseAnnotationPayload(null)).toBeNull();
    expect(parseAnnotationPayload({ v: 2, kind: 'draft', streamId: 's', shape: null })).toBeNull();
    expect(parseAnnotationPayload({ v: 1, kind: 'draft', streamId: '', shape: null })).toBeNull();
    expect(
      parseAnnotationPayload({
        v: 1,
        kind: 'shape',
        streamId: 's1',
        shape: { id: '1', tool: 'rect', color: '#ffffff', widthRatio: 0.005, points: [[0, 0]] },
      }),
    ).toBeNull();
    expect(
      parseAnnotationPayload({
        v: 1,
        kind: 'shape',
        streamId: 's1',
        shape: {
          id: '1',
          tool: 'pen',
          color: '#ffffff',
          widthRatio: 0.005,
          points: Array.from({ length: MAX_POINTS_PER_SHAPE + 1 }, () => [0.5, 0.5]),
        },
      }),
    ).toBeNull();
  });

  it('falls back to red when color is invalid', () => {
    expect(sanitizeColor('javascript:alert(1)')).toBe('#ef4444');
    expect(sanitizeColor('#22C55E')).toBe('#22c55e');
  });
});
