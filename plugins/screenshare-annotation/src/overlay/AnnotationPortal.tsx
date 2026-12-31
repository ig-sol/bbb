import React from 'react';
import { createPortal } from 'react-dom';
import { AnnotationShape, AnnotationTool } from '../sync/protocol';
import { AnnotationCanvas, SyncedShape } from './AnnotationCanvas';
import { AnnotationToolbar } from './AnnotationToolbar';

export interface AnnotationPortalProps {
  containerEl: HTMLElement | null;
  videoEl: HTMLVideoElement | null;
  shapes: ReadonlyArray<SyncedShape>;
  pendingShapes: ReadonlyArray<AnnotationShape>;
  remoteDraft: AnnotationShape | null;
  isPresenter: boolean;
  isAnnotating: boolean;
  tool: AnnotationTool;
  color: string;
  widthRatio: number;
  onSelectTool: (tool: AnnotationTool) => void;
  onSelectColor: (color: string) => void;
  onSelectWidthRatio: (ratio: number) => void;
  onDraftChange: (draft: AnnotationShape | null) => void;
  onCommitShapes: (shapes: AnnotationShape[]) => void;
  onEraseEntry: (entryId: string) => void;
  onUndo: () => void;
  onClearAll: () => void;
  onCloseAnnotating: () => void;
}

export const AnnotationPortal: React.FC<AnnotationPortalProps> = ({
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
  onSelectTool,
  onSelectColor,
  onSelectWidthRatio,
  onDraftChange,
  onCommitShapes,
  onEraseEntry,
  onUndo,
  onClearAll,
  onCloseAnnotating,
}) => {
  if (!containerEl || !videoEl || !containerEl.isConnected || !videoEl.isConnected) {
    return null;
  }

  return createPortal(
    <>
      <AnnotationCanvas
        containerEl={containerEl}
        videoEl={videoEl}
        shapes={shapes}
        pendingShapes={pendingShapes}
        remoteDraft={remoteDraft}
        isPresenter={isPresenter}
        isAnnotating={isAnnotating}
        tool={tool}
        color={color}
        widthRatio={widthRatio}
        onDraftChange={onDraftChange}
        onCommitShapes={onCommitShapes}
        onEraseEntry={onEraseEntry}
      />
      {isPresenter && isAnnotating && (
        <AnnotationToolbar
          tool={tool}
          color={color}
          widthRatio={widthRatio}
          canUndo={shapes.length > 0 || pendingShapes.length > 0}
          canClear={shapes.length > 0 || pendingShapes.length > 0}
          onSelectTool={onSelectTool}
          onSelectColor={onSelectColor}
          onSelectWidthRatio={onSelectWidthRatio}
          onUndo={onUndo}
          onClearAll={onClearAll}
          onClose={onCloseAnnotating}
        />
      )}
    </>,
    containerEl,
  );
};
