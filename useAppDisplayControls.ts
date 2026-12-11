import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { gameAudio } from './utils';
import { getConfig } from './constants';
import { initImageDnsPreconnect } from './imageOptimizer';

interface NavigatorWithMsMaxTouchPoints extends Navigator {
  msMaxTouchPoints?: number;
}
type ScreenOrientationLockType =
  | 'any'
  | 'natural'
  | 'landscape'
  | 'portrait'
  | 'portrait-primary'
  | 'portrait-secondary'
  | 'landscape-primary'
  | 'landscape-secondary';

type ScreenOrientationWithLock = Omit<ScreenOrientation, 'lock'> & {
  lock?: (orientation: ScreenOrientationLockType) => Promise<void>;
};
interface VendorDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitCancelFullScreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}
interface VendorElement extends HTMLElement {
  webkitRequestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void;
  mozRequestFullScreen?: (options?: FullscreenOptions) => Promise<void> | void;
  msRequestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void;
}
const getMsMaxTouchPoints = (): number =>
  (navigator as NavigatorWithMsMaxTouchPoints).msMaxTouchPoints ?? 0;

function isRealMobileTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const hasAnyFinePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(any-pointer: fine)').matches;
  const hasTouch =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    getMsMaxTouchPoints() > 0;
  const maxTouch = navigator.maxTouchPoints || getMsMaxTouchPoints() || 0;
  return uaMobile || (hasTouch && hasCoarsePointer && (!hasAnyFinePointer || maxTouch > 0));
}

export function useAppDisplayControls(
  isMobile: boolean,
  _isAppMountedRef: React.MutableRefObject<boolean>
) {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(false);
  const [isPortraitDismissed, setIsPortraitDismissed] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const isFullscreenPreferredRef = useRef<boolean>(false);

  // Unificar altura raíz a 100dvh (con fallback en píxeles si el navegador no soporta dvh)
  // antes del primer pintado para neutralizar el height: 100vh del contenedor externo y evitar recortes en móvil.
  useLayoutEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const supportsDvh =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('height', '100dvh');

    const styleId = 'app-dvh-root-guard';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent =
        'html, body, #root, #root > div {' +
        ' height: var(--app-dvh, 100dvh) !important;' +
        ' max-height: var(--app-dvh, 100dvh) !important;' +
        ' width: 100% !important;' +
        ' max-width: 100% !important;' +
        ' margin: 0 !important;' +
        ' overflow: hidden !important;' +
        ' overscroll-behavior: none;' +
        '}';
      document.head.appendChild(styleEl);
    }

    const syncViewportBounds = () => {
      const nextHeight = supportsDvh ? '100dvh' : `${window.innerHeight}px`;
      document.documentElement.style.setProperty('--app-dvh', nextHeight);
      document.documentElement.style.height = nextHeight;
      document.documentElement.style.width = '100%';
      document.documentElement.style.overflow = 'hidden';
      document.body.style.height = nextHeight;
      document.body.style.width = '100%';
      document.body.style.overflow = 'hidden';

      const root = document.getElementById('root');
      if (root) {
        root.style.height = nextHeight;
        root.style.maxHeight = nextHeight;
        root.style.width = '100%';
        root.style.overflow = 'hidden';
        if (root.firstElementChild) {
          const wrapper = root.firstElementChild as HTMLElement;
          wrapper.style.height = nextHeight;
          wrapper.style.maxHeight = nextHeight;
          wrapper.style.width = '100%';
          wrapper.style.overflow = 'hidden';
        }
      }
    };

    syncViewportBounds();

    if (!supportsDvh) {
      window.addEventListener('resize', syncViewportBounds);
      window.addEventListener('orientationchange', syncViewportBounds);
      window.visualViewport?.addEventListener('resize', syncViewportBounds);
      return () => {
        window.removeEventListener('resize', syncViewportBounds);
        window.removeEventListener('orientationchange', syncViewportBounds);
        window.visualViewport?.removeEventListener('resize', syncViewportBounds);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    try {
      window.parent.postMessage({ type: 'PREVIEW_READY' }, '*');
    } catch (_) {}

    const handleParentPing = (e: MessageEvent) => {
      if (
        e.data &&
        (e.data.type === 'PING' || e.data.type === 'CHECK_READY' || e.data.type === 'PREVIEW_PING')
      ) {
        try {
          window.parent.postMessage({ type: 'PREVIEW_READY' }, '*');
        } catch (_) {}
      }
    };
    window.addEventListener('message', handleParentPing);

    gameAudio.setVolume(getConfig('defaultSfxVolume'));
    initImageDnsPreconnect();

    return () => window.removeEventListener('message', handleParentPing);
  }, []);

  useEffect(() => {
    const checkTouch = () => {
      const hasTouch =
        typeof window !== 'undefined' &&
        ('ontouchstart' in window ||
          navigator.maxTouchPoints > 0 ||
          getMsMaxTouchPoints() > 0 ||
          /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
            navigator.userAgent
          ));
      setIsTouchDevice(Boolean(hasTouch || isMobile));
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, [isMobile]);

  const requestAppFullscreen = useCallback(() => {
    isFullscreenPreferredRef.current = true;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('dungeon_dice_fullscreen_pref', 'true');
      }
    } catch (_) {}

    try {
      const doc = document as VendorDocument;
      const docEl = document.documentElement as VendorElement;
      if (!docEl) return;

      if (
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      ) {
        setIsFullscreen(true);
        return;
      }

      const requestFn =
        docEl.requestFullscreen ||
        docEl.webkitRequestFullscreen ||
        docEl.mozRequestFullScreen ||
        docEl.msRequestFullscreen;

      if (typeof requestFn === 'function') {
        try {
          const res = requestFn.call(docEl, { navigationUI: 'hide' });
          if (res && typeof res.then === 'function') {
            res
              .then(() => {
                setIsFullscreen(true);
                if (isRealMobileTouchDevice()) {
                  const orientation = window.screen.orientation as
                    | ScreenOrientationWithLock
                    | undefined;
                  orientation?.lock?.('landscape').catch(() => {});
                }
              })
              .catch(() => {});
          } else {
            setIsFullscreen(true);
          }
        } catch (_) {
          // Algunos navegadores o iframes sin allowfullscreen rechazan el argumento o fullscreen
        }
      }
    } catch (_) {}
  }, []);

  const exitAppFullscreen = useCallback(() => {
    isFullscreenPreferredRef.current = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('dungeon_dice_fullscreen_pref', 'false');
      }
    } catch (_) {}

    try {
      const doc = document as VendorDocument;
      const exit =
        doc.exitFullscreen ||
        doc.webkitExitFullscreen ||
        doc.webkitCancelFullScreen ||
        doc.mozCancelFullScreen ||
        doc.msExitFullscreen;

      if (exit) {
        const p = exit.call(doc);
        if (p && typeof p.then === 'function') {
          p.then(() => setIsFullscreen(false)).catch(() => {});
        } else {
          setIsFullscreen(false);
        }
      } else {
        setIsFullscreen(false);
      }
    } catch (_) {
      setIsFullscreen(false);
    }
  }, []);

  const toggleAppFullscreen = useCallback(() => {
    const doc = document as VendorDocument;
    const isCurrentlyFs = Boolean(
      doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
    );

    if (isCurrentlyFs) {
      exitAppFullscreen();
    } else {
      requestAppFullscreen();
    }
  }, [exitAppFullscreen, requestAppFullscreen]);

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const savedPref = localStorage.getItem('dungeon_dice_fullscreen_pref');
        if (savedPref === 'true') {
          isFullscreenPreferredRef.current = true;
        }
      }
    } catch (_) {}

    const updateFsState = () => {
      const doc = document as VendorDocument;
      const isFs = Boolean(
        doc.fullscreenElement ||
          doc.webkitFullscreenElement ||
          doc.mozFullScreenElement ||
          doc.msFullscreenElement
      );
      setIsFullscreen(isFs);
      if (isFs) {
        isFullscreenPreferredRef.current = true;
      }
    };

    const checkOrientation = () => {
      const isVertical = window.innerHeight > window.innerWidth;
      const mobileTouch = isRealMobileTouchDevice();
      if (!isVertical) {
        setIsPortraitDismissed(false);
      }
      setIsPortrait(isVertical && isMobile && mobileTouch);
      updateFsState();
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    document.addEventListener('fullscreenchange', updateFsState);
    document.addEventListener('webkitfullscreenchange', updateFsState);
    document.addEventListener('mozfullscreenchange', updateFsState);
    document.addEventListener('MSFullscreenChange', updateFsState);

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
      document.removeEventListener('fullscreenchange', updateFsState);
      document.removeEventListener('webkitfullscreenchange', updateFsState);
      document.removeEventListener('mozfullscreenchange', updateFsState);
      document.removeEventListener('MSFullscreenChange', updateFsState);
    };
  }, [isMobile]);

  const dismissPortraitOverlay = useCallback(() => {
    setIsPortraitDismissed(true);
  }, []);

  return {
    isTouchDevice,
    isPortrait: isPortrait && !isPortraitDismissed,
    dismissPortraitOverlay,
    isFullscreen,
    requestAppFullscreen,
    exitAppFullscreen,
    toggleAppFullscreen,
  };
}
