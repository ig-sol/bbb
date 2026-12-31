import { describe, expect, it } from 'vitest';
import {
  clientPointToNormalized,
  computeRenderedVideoBox,
  normalizedToCanvasPx,
} from '../src/overlay/videoGeometry';

describe('videoGeometry', () => {
  it('returns exact video box when element aspect matches video aspect (16:9)', () => {
    const box = computeRenderedVideoBox(
      { left: 100, top: 50, width: 1280, height: 720 },
      { left: 100, top: 50, width: 1280, height: 720 },
      1920,
      1080,
    );
    expect(box).not.toBeNull();
    expect(box!.left).toBeCloseTo(0, 3);
    expect(box!.top).toBeCloseTo(0, 3);
    expect(box!.width).toBeCloseTo(1280, 3);
    expect(box!.height).toBeCloseTo(720, 3);
  });

  it('computes letterbox vertical insets for 16:9 stream on portrait mobile WebView', () => {
    // 360x640 portrait screen displaying a 1920x1080 (16:9) video -> rendered 360x202.5
    const box = computeRenderedVideoBox(
      { left: 0, top: 0, width: 360, height: 640 },
      { left: 0, top: 0, width: 360, height: 640 },
      1920,
      1080,
    );
    expect(box).not.toBeNull();
    expect(box!.width).toBeCloseTo(360, 3);
    expect(box!.height).toBeCloseTo(202.5, 3);
    expect(box!.left).toBeCloseTo(0, 3);
    expect(box!.top).toBeCloseTo((640 - 202.5) / 2, 3);
  });

  it('computes pillarbox horizontal insets for 4:3 stream on ultrawide monitor', () => {
    // 1600x600 container displaying 800x600 (4:3) video -> rendered 800x600 centered
    const box = computeRenderedVideoBox(
      { left: 20, top: 10, width: 1600, height: 600 },
      { left: 20, top: 10, width: 1600, height: 600 },
      800,
      600,
    );
    expect(box).not.toBeNull();
    expect(box!.width).toBeCloseTo(800, 3);
    expect(box!.height).toBeCloseTo(600, 3);
    expect(box!.left).toBeCloseTo(400, 3);
    expect(box!.top).toBeCloseTo(0, 3);
    expect(box!.clientLeft).toBeCloseTo(420, 3);
  });

  it('handles scaled 25% presenter preview centered inside container', () => {
    const box = computeRenderedVideoBox(
      { left: 0, top: 0, width: 1000, height: 800 },
      { left: 375, top: 300, width: 250, height: 200 },
      1920,
      1080,
    );
    expect(box).not.toBeNull();
    // 250x200 element (aspect 1.25) vs 16:9 (1.777...) -> letterboxed to 250 x 140.625
    expect(box!.width).toBeCloseTo(250, 3);
    expect(box!.height).toBeCloseTo(140.625, 3);
    expect(box!.left).toBeCloseTo(375, 3);
    expect(box!.top).toBeCloseTo(300 + (200 - 140.625) / 2, 3);
  });

  it('falls back to video element bounds when videoWidth/videoHeight are 0', () => {
    const box = computeRenderedVideoBox(
      { left: 10, top: 20, width: 800, height: 600 },
      { left: 10, top: 20, width: 800, height: 600 },
      0,
      0,
    );
    expect(box).toEqual({
      left: 0,
      top: 0,
      clientLeft: 10,
      clientTop: 20,
      width: 800,
      height: 600,
    });
  });

  it('returns null for zero-sized video element', () => {
    expect(
      computeRenderedVideoBox(
        { left: 0, top: 0, width: 800, height: 600 },
        { left: 0, top: 0, width: 0, height: 0 },
        1920,
        1080,
      ),
    ).toBeNull();
  });

  it('normalizes client coordinates and clamps out-of-bounds drag points', () => {
    const box = { clientLeft: 50, clientTop: 100, width: 400, height: 200 };
    expect(clientPointToNormalized(250, 200, box)).toEqual([0.5, 0.5]);
    expect(clientPointToNormalized(10, 500, box)).toEqual([0, 1]);
    expect(clientPointToNormalized(900, 0, box)).toEqual([1, 0]);
    expect(normalizedToCanvasPx([0.25, 0.75], 800, 400)).toEqual([200, 300]);
  });
});
