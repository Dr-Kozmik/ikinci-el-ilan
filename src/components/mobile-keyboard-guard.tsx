'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

export const MOBILE_VIEWPORT_MEDIA_QUERY = '(max-width: 63.999rem)';
export const KEYBOARD_VIEWPORT_DELTA_PX = 120;

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'range',
  'color',
  'hidden',
  'image',
]);

export function isTextEditableElement(element: Element | null): boolean {
  if (!element) return false;

  const tagName = element.tagName.toUpperCase();

  if (tagName === 'TEXTAREA') {
    return !element.hasAttribute('disabled') && !element.hasAttribute('readonly');
  }

  if (tagName === 'INPUT') {
    if (element.hasAttribute('disabled') || element.hasAttribute('readonly')) {
      return false;
    }
    const rawType = element.getAttribute('type');
    const type = (rawType ? rawType.trim() : 'text').toLowerCase() || 'text';
    return !NON_TEXT_INPUT_TYPES.has(type);
  }

  const contentEditableAttr = element.getAttribute('contenteditable');
  if (contentEditableAttr !== null) {
    const normalized = contentEditableAttr.trim().toLowerCase();
    return normalized === '' || normalized === 'true' || normalized === 'plaintext-only';
  }

  if (typeof HTMLElement !== 'undefined' && element instanceof HTMLElement && element.isContentEditable) {
    return true;
  }

  return false;
}

export type ViewportMetrics = {
  vvHeight: number;
  keyboardInset: number;
  viewportShrunk: boolean;
};

export function computeViewportMetrics(
  innerHeight: number,
  visualViewport: Pick<VisualViewport, 'height' | 'offsetTop'> | null | undefined,
): ViewportMetrics {
  const vvHeight = Math.max(0, Math.round(visualViewport?.height ?? innerHeight));
  const offsetTop = visualViewport?.offsetTop ?? 0;
  const rawDelta = visualViewport ? innerHeight - visualViewport.height : 0;
  const keyboardInset = Math.max(0, Math.round(rawDelta - offsetTop));
  const viewportShrunk = rawDelta > KEYBOARD_VIEWPORT_DELTA_PX;

  return {
    vvHeight,
    keyboardInset,
    viewportShrunk,
  };
}

export function shouldMarkKeyboardOpen(params: {
  isMobileViewport: boolean;
  hasEditableFocus: boolean;
  viewportShrunk: boolean;
}): boolean {
  return params.isMobileViewport && (params.hasEditableFocus || params.viewportShrunk);
}

function isCurrentlyMobileViewport(mediaQuery: MediaQueryList | null): boolean {
  if (mediaQuery) return mediaQuery.matches;
  return window.innerWidth < 1024;
}

export function MobileKeyboardGuard() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(MOBILE_VIEWPORT_MEDIA_QUERY)
        : null;

    let blurTimer: ReturnType<typeof setTimeout> | null = null;

    const clearBlurTimer = () => {
      if (blurTimer !== null) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
    };

    const sync = () => {
      const mobile = isCurrentlyMobileViewport(mediaQuery);
      const metrics = computeViewportMetrics(window.innerHeight, window.visualViewport);

      if (metrics.vvHeight > 0) {
        root.style.setProperty('--vv-height', `${metrics.vvHeight}px`);
      } else {
        root.style.removeProperty('--vv-height');
      }
      root.style.setProperty('--keyboard-inset', `${metrics.keyboardInset}px`);
      const header = document.querySelector<HTMLElement>('.campus-header');
      if (header) root.style.setProperty('--header-height', `${Math.round(header.getBoundingClientRect().height)}px`);

      const keyboardOpen = shouldMarkKeyboardOpen({
        isMobileViewport: mobile,
        hasEditableFocus: isTextEditableElement(document.activeElement),
        viewportShrunk: metrics.viewportShrunk,
      });

      if (keyboardOpen) {
        root.dataset.keyboardOpen = 'true';
      } else {
        delete root.dataset.keyboardOpen;
      }
    };

    const handleFocusIn = () => {
      clearBlurTimer();
      sync();
    };

    const handleFocusOut = () => {
      clearBlurTimer();
      blurTimer = setTimeout(() => {
        blurTimer = null;
        sync();
      }, 0);
    };

    sync();

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);

    if (mediaQuery) {
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', sync);
      } else {
        mediaQuery.addListener(sync);
      }
    }

    return () => {
      clearBlurTimer();
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('scroll', sync);

      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', sync);
        } else {
          mediaQuery.removeListener(sync);
        }
      }

      delete root.dataset.keyboardOpen;
      root.style.removeProperty('--vv-height');
      root.style.removeProperty('--keyboard-inset');
      root.style.removeProperty('--header-height');
    };
  }, []);

  // Re-evaluate after client-side route transitions in case a focused input unmounted.
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(MOBILE_VIEWPORT_MEDIA_QUERY)
        : null;
    const mobile = isCurrentlyMobileViewport(mediaQuery);
    const metrics = computeViewportMetrics(window.innerHeight, window.visualViewport);
    const keyboardOpen = shouldMarkKeyboardOpen({
      isMobileViewport: mobile,
      hasEditableFocus: isTextEditableElement(document.activeElement),
      viewportShrunk: metrics.viewportShrunk,
    });
    if (keyboardOpen) {
      root.dataset.keyboardOpen = 'true';
    } else {
      delete root.dataset.keyboardOpen;
    }
  }, [pathname]);

  return null;
}
