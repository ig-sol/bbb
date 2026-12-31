import { PointTuple, roundCoord } from '../sync/protocol';

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RenderedVideoBox {
  /** Offset left relative to containerRect.left (CSS px). */
  left: number;
  /** Offset top relative to containerRect.top (CSS px). */
  top: number;
  /** Absolute client left in viewport (CSS px). */
  clientLeft: number;
  /** Absolute client top in viewport (CSS px). */
  clientTop: number;
  /** Rendered video pixel area width (CSS px). */
  width: number;
  /** Rendered video pixel area height (CSS px). */
  height: number;
}

/**
 * Computes the exact rendered video content box inside an HTML <video> element
 * using `object-fit: contain` semantics (handling letterboxing & pillarboxing)
 * as well as scaled presenter previews (e.g., 25% vs 100% inside #screenshareContainer).
 */
export function computeRenderedVideoBox(
  containerRect: RectLike,
  videoRect: RectLike,
  videoWidth: number,
  videoHeight: number,
): RenderedVideoBox | null {
  if (
    !Number.isFinite(videoRect.width) ||
    !Number.isFinite(videoRect.height) ||
    videoRect.width <= 0 ||
    videoRect.height <= 0
  ) {
    return null;
  }

  let renderW = videoRect.width;
  let renderH = videoRect.height;
  let insetX = 0;
  let insetY = 0;

  if (
    Number.isFinite(videoWidth) &&
    Number.isFinite(videoHeight) &&
    videoWidth > 0 &&
    videoHeight > 0
  ) {
    const elementAspect = videoRect.width / videoRect.height;
    const videoAspect = videoWidth / videoHeight;

    if (elementAspect > videoAspect) {
      // Pillarbox: black bars on left and right
      renderH = videoRect.height;
      renderW = renderH * videoAspect;
      insetX = (videoRect.width - renderW) / 2;
    } else if (elementAspect < videoAspect) {
      // Letterbox: black bars on top and bottom (common on portrait mobile WebView)
      renderW = videoRect.width;
      renderH = renderW / videoAspect;
      insetY = (videoRect.height - renderH) / 2;
    }
  }

  const clientLeft = videoRect.left + insetX;
  const clientTop = videoRect.top + insetY;

  return {
    left: clientLeft - containerRect.left,
    top: clientTop - containerRect.top,
    clientLeft,
    clientTop,
    width: renderW,
    height: renderH,
  };
}

/**
 * Converts viewport client coordinates into normalized [0, 1] coordinates
 * relative to the rendered video content box.
 */
export function clientPointToNormalized(
  clientX: number,
  clientY: number,
  box: Pick<RenderedVideoBox, 'clientLeft' | 'clientTop' | 'width' | 'height'>,
): PointTuple | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const nx = (clientX - box.clientLeft) / box.width;
  const ny = (clientY - box.clientTop) / box.height;
  return [roundCoord(nx), roundCoord(ny)];
}

export function normalizedToCanvasPx(
  point: PointTuple,
  canvasWidth: number,
  canvasHeight: number,
): [number, number] {
  return [point[0] * canvasWidth, point[1] * canvasHeight];
}
