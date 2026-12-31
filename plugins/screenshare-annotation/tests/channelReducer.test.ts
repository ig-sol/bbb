import { describe, expect, it } from 'vitest';
import { DataChannelEntryResponseType } from 'bigbluebutton-html-plugin-sdk/dist/cjs/data-channel/types';
import { deriveChannelState } from '../src/sync/channelReducer';
import { AnnotationPayload } from '../src/sync/protocol';

function makeEntry(
  entryId: string,
  createdAt: string,
  payloadJson: AnnotationPayload,
  updatedAt = createdAt,
): DataChannelEntryResponseType<AnnotationPayload> {
  return {
    entryId,
    createdAt,
    updatedAt,
    createdBy: 'presenter-1',
    channelName: 'screenshare-annotation',
    subChannelName: 'default',
    pluginName: 'KotoraScreenshareAnnotation',
    toRoles: [],
    payloadJson,
  };
}

describe('deriveChannelState', () => {
  it('sorts Hasura DESC rows into chronological ASC order and filters by activeStreamId', () => {
    const entries = [
      makeEntry('e3', '2026-12-31T08:00:03.000Z', {
        v: 1,
        kind: 'shape',
        streamId: 'stream-new',
        shape: { id: 's3', tool: 'rect', color: '#3b82f6', widthRatio: 0.005, points: [[0.1, 0.1], [0.4, 0.4]] },
      }),
      makeEntry('e2', '2026-12-31T08:00:02.000Z', {
        v: 1,
        kind: 'shape',
        streamId: 'stream-old',
        shape: { id: 's2', tool: 'pen', color: '#ef4444', widthRatio: 0.005, points: [[0.1, 0.1], [0.2, 0.2]] },
      }),
      makeEntry('e1', '2026-12-31T08:00:01.000Z', {
        v: 1,
        kind: 'shape',
        streamId: 'stream-new',
        shape: { id: 's1', tool: 'arrow', color: '#facc15', widthRatio: 0.005, points: [[0.2, 0.2], [0.8, 0.8]] },
      }),
    ];

    const state = deriveChannelState(entries, 'stream-new', new Set());
    expect(state.shapes.map((item) => item.entryId)).toEqual(['e1', 'e3']);
    expect(state.totalEntriesForStream).toBe(2);
    expect(state.hasAnyEntries).toBe(true);
  });

  it('excludes optimistically erased entries and extracts the newest draft', () => {
    const entries = [
      makeEntry(
        'draft-1',
        '2026-12-31T08:00:01.000Z',
        {
          v: 1,
          kind: 'draft',
          streamId: 'stream-1',
          shape: { id: 'd1', tool: 'pen', color: '#22c55e', widthRatio: 0.005, points: [[0.1, 0.1], [0.3, 0.3]] },
        },
        '2026-12-31T08:00:05.000Z',
      ),
      makeEntry('shape-1', '2026-12-31T08:00:02.000Z', {
        v: 1,
        kind: 'shape',
        streamId: 'stream-1',
        shape: { id: 's1', tool: 'ellipse', color: '#ffffff', widthRatio: 0.005, points: [[0.2, 0.2], [0.5, 0.5]] },
      }),
    ];

    const state = deriveChannelState(entries, 'stream-1', new Set(['shape-1']));
    expect(state.shapes).toEqual([]);
    expect(state.draftEntryId).toBe('draft-1');
    expect(state.remoteDraft?.id).toBe('d1');
  });

  it('returns empty shapes when activeStreamId is null while tracking hasAnyEntries', () => {
    const entries = [
      makeEntry('shape-1', '2026-12-31T08:00:02.000Z', {
        v: 1,
        kind: 'shape',
        streamId: 'stream-old',
        shape: { id: 's1', tool: 'pen', color: '#ef4444', widthRatio: 0.005, points: [[0.1, 0.1]] },
      }),
    ];
    const state = deriveChannelState(entries, null, new Set());
    expect(state.shapes).toEqual([]);
    expect(state.hasAnyEntries).toBe(true);
  });
});
