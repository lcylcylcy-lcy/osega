import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

function syncAppHeight() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const vvH = window.visualViewport?.height || 0;
  const innerH = window.innerHeight || 0;
  let targetH = Math.max(vvH, innerH);

  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches;
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (isStandalone && isIOS) {
    const activeEl = document.activeElement;
    const isInputFocused =
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLTextAreaElement ||
      activeEl instanceof HTMLSelectElement;

    if (!isInputFocused) {
      const isLandscape = window.innerWidth > window.innerHeight;
      const expectedW = isLandscape
        ? Math.max(window.screen.width, window.screen.height)
        : Math.min(window.screen.width, window.screen.height);
      const expectedH = isLandscape
        ? Math.min(window.screen.width, window.screen.height)
        : Math.max(window.screen.width, window.screen.height);

      if (
        Math.abs(window.innerWidth - expectedW) <= 12 &&
        expectedH > targetH &&
        expectedH - targetH <= 120
      ) {
        targetH = expectedH;
      }
    }
  }

  if (targetH > 0) {
    document.documentElement.style.setProperty('--app-height', `${Math.round(targetH)}px`);
  }
}

if (typeof window !== 'undefined') {
  syncAppHeight();
  const scheduleSync = () => {
    syncAppHeight();
    window.setTimeout(syncAppHeight, 120);
    window.setTimeout(syncAppHeight, 360);
  };
  window.addEventListener('resize', syncAppHeight);
  window.addEventListener('orientationchange', scheduleSync);
  window.addEventListener('pageshow', scheduleSync);
  window.addEventListener('focusout', scheduleSync);
  window.visualViewport?.addEventListener('resize', syncAppHeight);
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
    registerSW({
      immediate: true,
      onRegisterError() {
        // Ignore service worker registration errors in restricted iframe/private contexts
      },
    });
  } else {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          if (reg.active?.scriptURL.includes('dev-sw') || reg.installing?.scriptURL.includes('dev-sw')) {
            void reg.unregister();
          }
        }
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
