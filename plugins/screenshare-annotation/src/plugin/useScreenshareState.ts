import { useEffect, useMemo, useState } from 'react';
import { PluginApi } from 'bigbluebutton-html-plugin-sdk';

interface ScreenshareRow {
  screenshareId?: string | null;
  stream?: string | null;
  stoppedAt?: string | null;
  vidWidth?: number | null;
  vidHeight?: number | null;
  contentType?: string | null;
}

interface ScreenshareSubscriptionResult {
  screenshare?: ScreenshareRow[];
}

const SCREENSHARE_SUBSCRIPTION = `
  subscription KotoraScreenshareAnnotationState {
    screenshare {
      screenshareId
      stream
      stoppedAt
      vidWidth
      vidHeight
      contentType
    }
  }
`;

export interface ScreenshareState {
  isScreensharing: boolean;
  activeStreamId: string | null;
  containerEl: HTMLElement | null;
  videoEl: HTMLVideoElement | null;
}

/**
 * Expands BBB's default 25% presenter preview to 100% when annotation mode is toggled on,
 * so the presenter can see and annotate accurately without having to hunt for the expand button.
 */
export function expandPresenterPreviewIfCollapsed(
  containerEl: HTMLElement | null,
  videoEl: HTMLVideoElement | null,
): void {
  if (!containerEl || !videoEl) return;
  const containerRect = containerEl.getBoundingClientRect();
  const videoRect = videoEl.getBoundingClientRect();
  if (containerRect.width <= 0 || containerRect.height <= 0) return;

  const isCollapsedPreview =
    videoRect.width < containerRect.width * 0.55 &&
    videoRect.height < containerRect.height * 0.55;

  if (!isCollapsedPreview) return;

  const switchBtn = containerEl.querySelector<HTMLButtonElement>('[data-test="switchButton"]');
  if (switchBtn) {
    switchBtn.click();
  }
}

export function useScreenshareState(pluginApi: PluginApi): ScreenshareState {
  const { data: subscriptionData } =
    pluginApi.useCustomSubscription!<ScreenshareSubscriptionResult>(SCREENSHARE_SUBSCRIPTION);

  const [domElements, setDomElements] = useState<{
    containerEl: HTMLElement | null;
    videoEl: HTMLVideoElement | null;
  }>({ containerEl: null, videoEl: null });

  const activeStreamId = useMemo(() => {
    const rows = subscriptionData?.screenshare;
    if (!Array.isArray(rows) || rows.length === 0) {
      return null;
    }
    const active = rows.find((row) => !row.stoppedAt) || rows[0];
    if (!active || active.stoppedAt) {
      return null;
    }
    const id = (active.stream || active.screenshareId || '').trim();
    return id.length > 0 ? id : null;
  }, [subscriptionData]);

  useEffect(() => {
    const syncDom = () => {
      const container = document.getElementById('screenshareContainer');
      const video = document.getElementById('screenshareVideo');
      const videoEl = video instanceof HTMLVideoElement ? video : null;

      setDomElements((prev) => {
        if (prev.containerEl === container && prev.videoEl === videoEl) {
          return prev;
        }
        return { containerEl: container, videoEl };
      });
    };

    syncDom();

    const observer = new MutationObserver(syncDom);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }

    const onLoadedMetadata = (e: Event) => {
      if (e.target instanceof HTMLVideoElement && e.target.id === 'screenshareVideo') {
        syncDom();
      }
    };
    document.addEventListener('loadedmetadata', onLoadedMetadata, true);

    return () => {
      observer.disconnect();
      document.removeEventListener('loadedmetadata', onLoadedMetadata, true);
    };
  }, [activeStreamId]);

  const isScreensharing = Boolean(activeStreamId && domElements.containerEl && domElements.videoEl);

  return {
    isScreensharing,
    activeStreamId,
    containerEl: domElements.containerEl,
    videoEl: domElements.videoEl,
  };
}
