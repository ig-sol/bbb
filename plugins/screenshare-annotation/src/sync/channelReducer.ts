import { DataChannelEntryResponseType } from 'bigbluebutton-html-plugin-sdk/dist/cjs/data-channel/types';
import { AnnotationPayload, AnnotationShape, parseAnnotationPayload } from './protocol';
import { SyncedShape } from '../overlay/AnnotationCanvas';

export interface DerivedChannelState {
  shapes: SyncedShape[];
  draftEntryId: string | null;
  remoteDraft: AnnotationShape | null;
  totalEntriesForStream: number;
  hasAnyEntries: boolean;
}

function compareEntriesAsc(
  a: DataChannelEntryResponseType<AnnotationPayload>,
  b: DataChannelEntryResponseType<AnnotationPayload>,
): number {
  const timeA = Date.parse(a.createdAt || '');
  const timeB = Date.parse(b.createdAt || '');
  if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  return a.entryId.localeCompare(b.entryId);
}

/**
 * Extracts validated shapes (in chronological drawing order) and the active draft entry
 * for `activeStreamId` from raw BBB DataChannel rows (which Hasura sends in createdAt DESC order).
 */
export function deriveChannelState(
  rawEntries: ReadonlyArray<DataChannelEntryResponseType<AnnotationPayload>> | undefined,
  activeStreamId: string | null,
  optimisticallyErasedIds: ReadonlySet<string>,
): DerivedChannelState {
  if (!rawEntries || rawEntries.length === 0) {
    return {
      shapes: [],
      draftEntryId: null,
      remoteDraft: null,
      totalEntriesForStream: 0,
      hasAnyEntries: false,
    };
  }

  if (!activeStreamId) {
    return {
      shapes: [],
      draftEntryId: null,
      remoteDraft: null,
      totalEntriesForStream: 0,
      hasAnyEntries: rawEntries.length > 0,
    };
  }

  const sorted = [...rawEntries].sort(compareEntriesAsc);
  const shapes: SyncedShape[] = [];
  let draftEntryId: string | null = null;
  let draftUpdatedAt = -1;
  let remoteDraft: AnnotationShape | null = null;
  let totalEntriesForStream = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const entry = sorted[i];
    const parsed = parseAnnotationPayload(entry.payloadJson);
    if (!parsed || parsed.streamId !== activeStreamId) {
      continue;
    }

    totalEntriesForStream += 1;

    if (parsed.kind === 'shape') {
      if (!optimisticallyErasedIds.has(entry.entryId)) {
        shapes.push({
          entryId: entry.entryId,
          shape: parsed.shape,
        });
      }
      continue;
    }

    if (parsed.kind === 'draft') {
      const updatedMs = Date.parse(entry.updatedAt || entry.createdAt || '');
      const sortKey = Number.isFinite(updatedMs) ? updatedMs : i;
      if (draftEntryId === null || sortKey >= draftUpdatedAt) {
        draftEntryId = entry.entryId;
        draftUpdatedAt = sortKey;
        remoteDraft = parsed.shape;
      }
    }
  }

  return {
    shapes,
    draftEntryId,
    remoteDraft,
    totalEntriesForStream,
    hasAnyEntries: rawEntries.length > 0,
  };
}
