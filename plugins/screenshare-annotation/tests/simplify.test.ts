import { describe, expect, it } from 'vitest';
import {
  appendPointIfFarEnough,
  chunkPolyline,
  simplifyPolyline,
} from '../src/sync/simplify';
import { PointTuple } from '../src/sync/protocol';

describe('simplify', () => {
  it('filters consecutive points closer than minDistance', () => {
    let pts: PointTuple[] = [];
    pts = appendPointIfFarEnough(pts, [0.1, 0.1], 0.01);
    pts = appendPointIfFarEnough(pts, [0.102, 0.102], 0.01);
    pts = appendPointIfFarEnough(pts, [0.12, 0.1], 0.01);
    expect(pts).toEqual([
      [0.1, 0.1],
      [0.12, 0.1],
    ]);
  });

  it('reduces collinear points to start and end via RDP', () => {
    const line: PointTuple[] = [];
    for (let i = 0; i <= 50; i += 1) {
      line.push([i / 50, i / 50]);
    }
    const simplified = simplifyPolyline(line, 0.002, 250);
    expect(simplified).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('preserves sharp corners while enforcing maxPoints cap', () => {
    const zigzag: PointTuple[] = [];
    for (let i = 0; i < 400; i += 1) {
      zigzag.push([i / 400, i % 2 === 0 ? 0.2 : 0.8]);
    }
    const simplified = simplifyPolyline(zigzag, 0.001, 100);
    expect(simplified.length).toBeLessThanOrEqual(100);
    expect(simplified[0]).toEqual([0, 0.2]);
    expect(simplified[simplified.length - 1]).toEqual(zigzag[zigzag.length - 1]);
  });

  it('splits very long polylines into overlapping chunks bounded by maxPoints', () => {
    const pts: PointTuple[] = Array.from({ length: 505 }, (_, i) => [i / 505, 0.5]);
    const chunks = chunkPolyline(pts, 250);
    expect(chunks.length).toBe(3);
    expect(chunks[0].length).toBe(250);
    expect(chunks[1].length).toBe(250);
    expect(chunks[2].length).toBe(7);
    // Overlapping stitch point guarantees seamless visual stroke
    expect(chunks[0][chunks[0].length - 1]).toEqual(chunks[1][0]);
    expect(chunks[1][chunks[1].length - 1]).toEqual(chunks[2][0]);
  });
});
