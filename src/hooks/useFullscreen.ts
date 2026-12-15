import { useCallback, useEffect, useState } from 'react';

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export function useFullscreen(onUnavailable?: (reason: string) => void) {
  const getActiveFsElement = (): Element | null => {
    if (typeof document === 'undefined') return null;
    const doc = document as FullscreenDoc;
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  };

  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(getActiveFsElement()));

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));

  const isSupported =
    typeof document !== 'undefined' &&
    (() => {
      const doc = document as FullscreenDoc;
      const el = document.documentElement as FullscreenEl;
      if (doc.fullscreenEnabled === false || doc.webkitFullscreenEnabled === false) {
        return false;
      }
      return Boolean(el?.requestFullscreen || el?.webkitRequestFullscreen);
    })();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setIsFullscreen(Boolean(getActiveFsElement()));
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const doc = document as FullscreenDoc;
    const el = document.documentElement as FullscreenEl;

    const getUnsupportedMessage = () => {
      const isIOS =
        /iP(hone|ad|od)/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (isIOS) {
        return isStandalone
          ? '目前已是以主畫面全螢幕模式開啟'
          : 'iPhone / iPad Safari 請點下方「分享 → 加入主畫面」即可全螢幕遊玩';
      }
      return '目前瀏覽器或嵌入視窗不支援全螢幕 API';
    };

    try {
      if (getActiveFsElement()) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        return;
      }

      if (doc.fullscreenEnabled === false || doc.webkitFullscreenEnabled === false) {
        onUnavailable?.(getUnsupportedMessage());
        return;
      }

      if (el.requestFullscreen) {
        try {
          await el.requestFullscreen({ navigationUI: 'hide' });
        } catch {
          await el.requestFullscreen();
        }
        return;
      }

      if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        return;
      }

      onUnavailable?.(getUnsupportedMessage());
    } catch {
      onUnavailable?.(getUnsupportedMessage());
    }
  }, [isStandalone, onUnavailable]);

  return {
    isFullscreen,
    isSupported,
    isStandalone,
    toggleFullscreen,
  };
}
