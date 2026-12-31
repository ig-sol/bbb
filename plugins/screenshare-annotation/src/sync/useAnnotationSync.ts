import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DataChannelTypes,
  PluginApi,
  RESET_DATA_CHANNEL,
} from 'bigbluebutton-html-plugin-sdk';
import {
  AnnotationPayload,
  AnnotationShape,
  DATA_CHANNEL_NAME,
  DATA_SUBCHANNEL_NAME,
  PROTOCOL_VERSION,
} from './protocol';
import { deriveChannelState } from './channelReducer';
import { simplifyPolyline } from './simplify';
import { SyncedShape } from '../overlay/AnnotationCanvas';

const DRAFT_THROTTLE_MS = 150;
const DRAFT_MAX_POINTS = 120;
const PENDING_EXPIRE_MS = 10000;

interface PendingShapeItem {
  shape: AnnotationShape;
  createdAt: number;
}

export interface UseAnnotationSyncOptions {
  pluginApi: PluginApi;
  activeStreamId: string | null;
  isPresenter: boolean;
}

export interface UseAnnotationSyncResult {
  shapes: SyncedShape[];
  pendingShapes: AnnotationShape[];
  remoteDraft: AnnotationShape | null;
  updateDraft: (draft: AnnotationShape | null) => void;
  commitShapes: (shapesToCommit: AnnotationShape[]) => void;
  eraseEntry: (entryId: string) => void;
  undoLast: () => void;
  clearAll: () => void;
}

export function useAnnotationSync({
  pluginApi,
  activeStreamId,
  isPresenter,
}: UseAnnotationSyncOptions): UseAnnotationSyncResult {
  const { data: channelResponse, pushEntry, deleteEntry, replaceEntry } =
    pluginApi.useDataChannel!<AnnotationPayload>(
      DATA_CHANNEL_NAME,
      DataChannelTypes.ALL_ITEMS,
      DATA_SUBCHANNEL_NAME,
    );

  const [pendingItems, setPendingItems] = useState<PendingShapeItem[]>([]);
  const [erasedIds, setErasedIds] = useState<Set<string>>(() => new Set());

  const draftThrottleTimerRef = useRef<number | null>(null);
  const lastDraftSentAtRef = useRef<number>(0);
  const queuedDraftRef = useRef<AnnotationShape | null>(null);
  const creatingDraftRef = useRef<boolean>(false);
  const prevStreamIdRef = useRef<string | null>(null);
  const wasPresenterRef = useRef<boolean>(false);

  const derived = useMemo(
    () => deriveChannelState(channelResponse?.data, activeStreamId, erasedIds),
    [channelResponse?.data, activeStreamId, erasedIds],
  );

  const draftEntryIdRef = useRef<string | null>(null);
  draftEntryIdRef.current = derived.draftEntryId;
  if (derived.draftEntryId) {
    creatingDraftRef.current = false;
  }

  const hasAnyEntriesRef = useRef<boolean>(false);
  hasAnyEntriesRef.current = derived.hasAnyEntries;

  // Prune optimistic pending shapes once echoed by server or expired.
  useEffect(() => {
    if (pendingItems.length === 0) return;
    const serverIds = new Set(derived.shapes.map((item) => item.shape.id));
    const now = Date.now();
    setPendingItems((prev) => {
      const next = prev.filter(
        (item) => !serverIds.has(item.shape.id) && now - item.createdAt < PENDING_EXPIRE_MS,
      );
      return next.length === prev.length ? prev : next;
    });
  }, [derived.shapes, pendingItems.length]);

  // Prune optimistic erasedIds once server removes them.
  useEffect(() => {
    if (erasedIds.size === 0) return;
    const presentIds = new Set((channelResponse?.data || []).map((entry) => entry.entryId));
    setErasedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (presentIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [channelResponse?.data, erasedIds.size]);

  const cancelDraftTimer = useCallback(() => {
    if (draftThrottleTimerRef.current !== null) {
      window.clearTimeout(draftThrottleTimerRef.current);
      draftThrottleTimerRef.current = null;
    }
    queuedDraftRef.current = null;
  }, []);

  // Reset local optimistic state and wipe server channel cleanly when stream changes or ends.
  useEffect(() => {
    const prevStreamId = prevStreamIdRef.current;
    const wasPresenter = wasPresenterRef.current;

    if (prevStreamId !== activeStreamId) {
      cancelDraftTimer();
      creatingDraftRef.current = false;
      setPendingItems([]);
      setErasedIds(new Set());

      const shouldResetServerChannel =
        Boolean(prevStreamId) &&
        (isPresenter || wasPresenter) &&
        hasAnyEntriesRef.current &&
        typeof deleteEntry === 'function';

      if (shouldResetServerChannel) {
        deleteEntry([RESET_DATA_CHANNEL]);
      }
    }

    prevStreamIdRef.current = activeStreamId;
    wasPresenterRef.current = isPresenter;
  }, [activeStreamId, isPresenter, cancelDraftTimer, deleteEntry]);

  useEffect(() => () => cancelDraftTimer(), [cancelDraftTimer]);

  const sendDraftPayload = useCallback(
    (draft: AnnotationShape | null) => {
      if (!isPresenter || !activeStreamId) return;

      const compactShape: AnnotationShape | null = draft
        ? draft.tool === 'pen' && draft.points.length > DRAFT_MAX_POINTS
          ? { ...draft, points: simplifyPolyline(draft.points, 0.003, DRAFT_MAX_POINTS) }
          : draft
        : null;

      const payload: AnnotationPayload = {
        v: PROTOCOL_VERSION,
        kind: 'draft',
        streamId: activeStreamId,
        shape: compactShape,
      };

      const existingDraftId = draftEntryIdRef.current;
      if (existingDraftId && typeof replaceEntry === 'function') {
        replaceEntry(existingDraftId, payload);
        lastDraftSentAtRef.current = Date.now();
        return;
      }

      // Only create the single draft entry when there is actually something to show.
      if (compactShape && !creatingDraftRef.current && typeof pushEntry === 'function') {
        creatingDraftRef.current = true;
        pushEntry(payload);
        lastDraftSentAtRef.current = Date.now();
      }
    },
    [isPresenter, activeStreamId, pushEntry, replaceEntry],
  );

  const updateDraft = useCallback(
    (draft: AnnotationShape | null) => {
      if (!isPresenter || !activeStreamId) return;

      if (draft === null) {
        cancelDraftTimer();
        sendDraftPayload(null);
        return;
      }

      const elapsed = Date.now() - lastDraftSentAtRef.current;
      if (elapsed >= DRAFT_THROTTLE_MS) {
        cancelDraftTimer();
        sendDraftPayload(draft);
        return;
      }

      queuedDraftRef.current = draft;
      if (draftThrottleTimerRef.current === null) {
        draftThrottleTimerRef.current = window.setTimeout(() => {
          draftThrottleTimerRef.current = null;
          const queued = queuedDraftRef.current;
          queuedDraftRef.current = null;
          if (queued) {
            sendDraftPayload(queued);
          }
        }, DRAFT_THROTTLE_MS - elapsed);
      }
    },
    [isPresenter, activeStreamId, cancelDraftTimer, sendDraftPayload],
  );

  const commitShapes = useCallback(
    (shapesToCommit: AnnotationShape[]) => {
      if (!isPresenter || !activeStreamId || shapesToCommit.length === 0) return;
      if (typeof pushEntry !== 'function') return;

      const now = Date.now();
      setPendingItems((prev) => [
        ...prev,
        ...shapesToCommit.map((shape) => ({ shape, createdAt: now })),
      ]);

      for (let i = 0; i < shapesToCommit.length; i += 1) {
        pushEntry({
          v: PROTOCOL_VERSION,
          kind: 'shape',
          streamId: activeStreamId,
          shape: shapesToCommit[i],
        });
      }
    },
    [isPresenter, activeStreamId, pushEntry],
  );

  const eraseEntry = useCallback(
    (entryId: string) => {
      if (!isPresenter || !entryId || typeof deleteEntry !== 'function') return;
      setErasedIds((prev) => {
        if (prev.has(entryId)) return prev;
        const next = new Set(prev);
        next.add(entryId);
        return next;
      });
      deleteEntry([entryId]);
    },
    [isPresenter, deleteEntry],
  );

  const undoLast = useCallback(() => {
    if (!isPresenter) return;
    if (derived.shapes.length > 0) {
      const last = derived.shapes[derived.shapes.length - 1];
      eraseEntry(last.entryId);
      return;
    }
    setPendingItems((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
  }, [isPresenter, derived.shapes, eraseEntry]);

  const clearAll = useCallback(() => {
    if (!isPresenter) return;
    cancelDraftTimer();
    creatingDraftRef.current = false;
    setPendingItems([]);
    setErasedIds(new Set());
    if (typeof deleteEntry === 'function') {
      deleteEntry([RESET_DATA_CHANNEL]);
    }
  }, [isPresenter, cancelDraftTimer, deleteEntry]);

  const pendingShapes = useMemo(
    () => pendingItems.map((item) => item.shape),
    [pendingItems],
  );

  return {
    shapes: derived.shapes,
    pendingShapes,
    remoteDraft: derived.remoteDraft,
    updateDraft,
    commitShapes,
    eraseEntry,
    undoLast,
    clearAll,
  };
}
