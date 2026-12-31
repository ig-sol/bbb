import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnnotationShape,
  AnnotationTool,
  DrawTool,
  PointTuple,
  createShapeId,
} from '../sync/protocol';
import {
  appendPointIfFarEnough,
  chunkPolyline,
  simplifyPolyline,
} from '../sync/simplify';
import { renderAllShapes } from '../render/drawEngine';
import { findHitShapeIndex } from '../render/hitTest';
import {
  RenderedVideoBox,
  clientPointToNormalized,
  computeRenderedVideoBox,
} from './videoGeometry';

export interface SyncedShape {
  entryId: string;
  shape: AnnotationShape;
}

export interface AnnotationCanvasProps {
  containerEl: HTMLElement;
  videoEl: HTMLVideoElement;
  shapes: ReadonlyArray<SyncedShape>;
  pendingShapes: ReadonlyArray<AnnotationShape>;
  remoteDraft: AnnotationShape | null;
  isPresenter: boolean;
  isAnnotating: boolean;
  tool: AnnotationTool;
  color: string;
  widthRatio: number;
  onDraftChange: (draft: AnnotationShape | null) => void;
  onCommitShapes: (shapes: AnnotationShape[]) => void;
  onEraseEntry: (entryId: string) => void;
}

const MIN_SHAPE_DRAG_DIST = 0.004;

export const AnnotationCanvas: React.FC<AnnotationCanvasProps> = ({
  containerEl,
  videoEl,
  shapes,
  pendingShapes,
  remoteDraft,
  isPresenter,
  isAnnotating,
  tool,
  color,
  widthRatio,
  onDraftChange,
  onCommitShapes,
  onEraseEntry,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [box, setBox] = useState<RenderedVideoBox | null>(null);
  const [localDraft, setLocalDraft] = useState<AnnotationShape | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const localDraftRef = useRef<AnnotationShape | null>(null);
  const erasedDuringGestureRef = useRef<Set<string>>(new Set());

  const updateBox = useCallback(() => {
    const next = computeRenderedVideoBox(
      containerEl.getBoundingClientRect(),
      videoEl.getBoundingClientRect(),
      videoEl.videoWidth,
      videoEl.videoHeight,
    );
    setBox((prev) => {
      if (
        prev &&
        next &&
        Math.abs(prev.left - next.left) < 0.5 &&
        Math.abs(prev.top - next.top) < 0.5 &&
        Math.abs(prev.width - next.width) < 0.5 &&
        Math.abs(prev.height - next.height) < 0.5 &&
        Math.abs(prev.clientLeft - next.clientLeft) < 0.5 &&
        Math.abs(prev.clientTop - next.clientTop) < 0.5
      ) {
        return prev;
      }
      return next;
    });
  }, [containerEl, videoEl]);

  useEffect(() => {
    updateBox();

    const resizeObserver = new ResizeObserver(updateBox);
    resizeObserver.observe(containerEl);
    resizeObserver.observe(videoEl);

    const styleObserver = new MutationObserver(updateBox);
    styleObserver.observe(videoEl, { attributes: true, attributeFilter: ['style', 'class'] });

    videoEl.addEventListener('loadedmetadata', updateBox);
    videoEl.addEventListener('resize', updateBox);
    videoEl.addEventListener('playing', updateBox);
    window.addEventListener('resize', updateBox);
    document.addEventListener('fullscreenchange', updateBox);
    document.addEventListener('webkitfullscreenchange', updateBox);

    return () => {
      resizeObserver.disconnect();
      styleObserver.disconnect();
      videoEl.removeEventListener('loadedmetadata', updateBox);
      videoEl.removeEventListener('resize', updateBox);
      videoEl.removeEventListener('playing', updateBox);
      window.removeEventListener('resize', updateBox);
      document.removeEventListener('fullscreenchange', updateBox);
      document.removeEventListener('webkitfullscreenchange', updateBox);
    };
  }, [containerEl, videoEl, updateBox]);

  // Cancel any in-progress stroke if annotation turns off or presenter loses role.
  useEffect(() => {
    if (!isPresenter || !isAnnotating) {
      activePointerIdRef.current = null;
      if (localDraftRef.current) {
        localDraftRef.current = null;
        setLocalDraft(null);
        onDraftChange(null);
      }
    }
  }, [isPresenter, isAnnotating, onDraftChange]);

  // Render all synced + optimistic pending + active draft shapes onto high-DPI canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !box || box.width <= 0 || box.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetWidth = Math.max(1, Math.round(box.width * dpr));
    const targetHeight = Math.max(1, Math.round(box.height * dpr));

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const serverIds = new Set(shapes.map((item) => item.shape.id));
    const mergedShapes: AnnotationShape[] = shapes.map((item) => item.shape);
    for (let i = 0; i < pendingShapes.length; i += 1) {
      if (!serverIds.has(pendingShapes[i].id)) {
        mergedShapes.push(pendingShapes[i]);
      }
    }

    const activeDraft = isPresenter
      ? localDraft
      : remoteDraft && !serverIds.has(remoteDraft.id)
        ? remoteDraft
        : null;
    renderAllShapes(ctx, mergedShapes, activeDraft, box.width, box.height);
  }, [box, shapes, pendingShapes, localDraft, remoteDraft, isPresenter]);

  const tryEraseAt = useCallback(
    (point: PointTuple) => {
      if (!box || box.height <= 0) return;
      const aspect = box.width / box.height;
      const candidates = shapes.filter((item) => !erasedDuringGestureRef.current.has(item.entryId));
      const idx = findHitShapeIndex(
        candidates.map((item) => item.shape),
        point,
        aspect,
      );
      if (idx >= 0) {
        const hit = candidates[idx];
        erasedDuringGestureRef.current.add(hit.entryId);
        onEraseEntry(hit.entryId);
      }
    },
    [box, shapes, onEraseEntry],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isPresenter || !isAnnotating || !box) return;
      if (!e.isPrimary) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // Refresh box coordinates right before stroke start in case layout shifted.
      const freshBox = computeRenderedVideoBox(
        containerEl.getBoundingClientRect(),
        videoEl.getBoundingClientRect(),
        videoEl.videoWidth,
        videoEl.videoHeight,
      );
      const activeBox = freshBox || box;
      const pt = clientPointToNormalized(e.clientX, e.clientY, activeBox);
      if (!pt) return;

      e.preventDefault();
      e.stopPropagation();

      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic/webview environments.
      }

      if (tool === 'eraser') {
        erasedDuringGestureRef.current.clear();
        tryEraseAt(pt);
        return;
      }

      const drawTool: DrawTool = tool;
      const draft: AnnotationShape = {
        id: createShapeId(),
        tool: drawTool,
        color,
        widthRatio,
        points: drawTool === 'pen' ? [pt] : [pt, pt],
      };
      localDraftRef.current = draft;
      setLocalDraft(draft);
      onDraftChange(draft);
    },
    [isPresenter, isAnnotating, box, containerEl, videoEl, tool, color, widthRatio, tryEraseAt, onDraftChange],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId || !box) return;

      const pt = clientPointToNormalized(e.clientX, e.clientY, box);
      if (!pt) return;

      e.preventDefault();

      if (tool === 'eraser') {
        tryEraseAt(pt);
        return;
      }

      const current = localDraftRef.current;
      if (!current) return;

      let updated: AnnotationShape;
      if (current.tool === 'pen') {
        const nextPoints = appendPointIfFarEnough(current.points, pt);
        if (nextPoints === current.points) return;
        updated = { ...current, points: nextPoints };
      } else {
        updated = { ...current, points: [current.points[0], pt] };
      }

      localDraftRef.current = updated;
      setLocalDraft(updated);
      onDraftChange(updated);
    },
    [box, tool, tryEraseAt, onDraftChange],
  );

  const finishPointerGesture = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors.
      }

      if (tool === 'eraser') {
        erasedDuringGestureRef.current.clear();
        return;
      }

      const current = localDraftRef.current;
      localDraftRef.current = null;
      setLocalDraft(null);
      onDraftChange(null);

      if (cancelled || !current || current.points.length === 0) return;

      if (current.tool === 'pen') {
        const chunks = chunkPolyline(current.points);
        const committed: AnnotationShape[] = chunks.map((pts, index) => ({
          ...current,
          id: index === 0 ? current.id : createShapeId(),
          points: simplifyPolyline(pts),
        }));
        onCommitShapes(committed);
        return;
      }

      const [start, end] = current.points;
      if (Math.hypot(end[0] - start[0], end[1] - start[1]) < MIN_SHAPE_DRAG_DIST) {
        return;
      }
      onCommitShapes([current]);
    },
    [tool, onDraftChange, onCommitShapes],
  );

  if (!box || box.width <= 0 || box.height <= 0) {
    return null;
  }

  const interactive = isPresenter && isAnnotating;

  return (
    <canvas
      ref={canvasRef}
      data-test="kotoraScreenshareAnnotationCanvas"
      aria-label="Lớp chú thích chia sẻ màn hình"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerGesture(e, false)}
      onPointerCancel={(e) => finishPointerGesture(e, true)}
      style={{
        position: 'absolute',
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        zIndex: 1,
        pointerEvents: interactive ? 'auto' : 'none',
        touchAction: interactive ? 'none' : 'auto',
        cursor: !interactive ? 'default' : tool === 'eraser' ? 'cell' : 'crosshair',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    />
  );
};
