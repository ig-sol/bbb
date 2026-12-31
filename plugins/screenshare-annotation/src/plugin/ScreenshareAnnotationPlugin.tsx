import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BbbPluginSdk,
  PluginApi,
  ScreenshareHelperButton,
  ScreenshareHelperItemPosition,
} from 'bigbluebutton-html-plugin-sdk';
import {
  AnnotationTool,
  COLOR_PALETTE,
  THICKNESS_OPTIONS,
} from '../sync/protocol';
import { useAnnotationSync } from '../sync/useAnnotationSync';
import { AnnotationPortal } from '../overlay/AnnotationPortal';
import {
  expandPresenterPreviewIfCollapsed,
  useScreenshareState,
} from './useScreenshareState';

export interface ScreenshareAnnotationPluginProps {
  pluginUuid: string;
  pluginName: string;
}

export const ScreenshareAnnotationPlugin: React.FC<ScreenshareAnnotationPluginProps> = ({
  pluginUuid,
  pluginName,
}) => {
  const pluginApi: PluginApi = useMemo(() => {
    BbbPluginSdk.initialize(pluginUuid);
    return BbbPluginSdk.getPluginApi(pluginUuid, pluginName);
  }, [pluginUuid, pluginName]);

  const currentUserResponse = pluginApi.useCurrentUser!();
  const isPresenter = Boolean(currentUserResponse?.data?.presenter);

  const {
    isScreensharing,
    activeStreamId,
    containerEl,
    videoEl,
  } = useScreenshareState(pluginApi);

  const [isAnnotating, setIsAnnotating] = useState(false);
  const [tool, setTool] = useState<AnnotationTool>('pen');
  const [color, setColor] = useState<string>(COLOR_PALETTE[0].hex);
  const [widthRatio, setWidthRatio] = useState<number>(THICKNESS_OPTIONS[1].ratio);

  const {
    shapes,
    pendingShapes,
    remoteDraft,
    updateDraft,
    commitShapes,
    eraseEntry,
    undoLast,
    clearAll,
  } = useAnnotationSync({
    pluginApi,
    activeStreamId,
    isPresenter,
  });

  // Always exit annotation mode if presenter loses role, stops sharing, or switches stream.
  useEffect(() => {
    if (!isPresenter || !isScreensharing) {
      setIsAnnotating(false);
    }
  }, [isPresenter, isScreensharing, activeStreamId]);

  const toggleAnnotating = useCallback(() => {
    setIsAnnotating((prev) => {
      const next = !prev;
      if (next) {
        expandPresenterPreviewIfCollapsed(containerEl, videoEl);
      } else {
        updateDraft(null);
      }
      return next;
    });
  }, [containerEl, videoEl, updateDraft]);

  const closeAnnotating = useCallback(() => {
    setIsAnnotating(false);
    updateDraft(null);
  }, [updateDraft]);

  // Inject the Presenter Annotate toggle button into BBB's official TOP_LEFT screenshare helper slot,
  // avoiding conflict with BBB's switch/fullscreen button (TOP_RIGHT) and Kotora's camera PiP button (bottom-center).
  useEffect(() => {
    if (!isPresenter || !isScreensharing) {
      pluginApi.setScreenshareHelperItems([]);
      return;
    }

    const annotateButton = new ScreenshareHelperButton({
      id: 'kotora-screenshare-annotate-toggle',
      icon: isAnnotating ? 'close' : 'pen_tool',
      label: isAnnotating ? 'Tắt chú thích' : 'Vẽ chú thích',
      tooltip: isAnnotating
        ? 'Thoát chế độ vẽ chú thích trên màn hình chia sẻ'
        : 'Vẽ chú thích trực tiếp lên màn hình chia sẻ',
      disabled: false,
      hasSeparator: false,
      position: ScreenshareHelperItemPosition.TOP_LEFT,
      dataTest: 'kotoraScreenshareAnnotateToggle',
      onClick: () => {
        toggleAnnotating();
      },
    });

    pluginApi.setScreenshareHelperItems([annotateButton]);

    return () => {
      pluginApi.setScreenshareHelperItems([]);
    };
  }, [pluginApi, isPresenter, isScreensharing, isAnnotating, toggleAnnotating]);

  if (!isScreensharing) {
    return null;
  }

  return (
    <AnnotationPortal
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
      onSelectTool={setTool}
      onSelectColor={setColor}
      onSelectWidthRatio={setWidthRatio}
      onDraftChange={updateDraft}
      onCommitShapes={commitShapes}
      onEraseEntry={eraseEntry}
      onUndo={undoLast}
      onClearAll={clearAll}
      onCloseAnnotating={closeAnnotating}
    />
  );
};
