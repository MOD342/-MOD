export type RemoteActionType =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'back'
  | 'play-pause'
  | 'play'
  | 'pause'
  | 'stop'
  | 'seek-forward'
  | 'seek-backward'
  | 'next'
  | 'prev'
  | 'menu'
  | 'info'
  | 'color-red'
  | 'color-green'
  | 'color-yellow'
  | 'color-blue';

export interface RemoteActionDetail {
  action: RemoteActionType;
  key: string;
  keyCode: number;
  originalEvent: KeyboardEvent;
}

export const REMOTE_ACTION_EVENT = 'otaku:remote-action';
export const INPUT_MODE_CHANGED_EVENT = 'otaku:input-mode-changed';

let initialized = false;

function setInputMode(mode: 'remote' | 'keyboard' | 'pointer' | 'touch'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prev = root.dataset.inputMode;
  if (prev !== mode) {
    root.dataset.inputMode = mode;
    const isTvDevice = root.dataset.device === 'tv';
    root.dataset.tvFocus = isTvDevice || mode === 'remote' ? 'true' : 'false';
    const wasRemote = prev === 'remote';
    const isNowRemote = mode === 'remote';
    if (wasRemote !== isNowRemote) {
      try {
        window.dispatchEvent(new CustomEvent(INPUT_MODE_CHANGED_EVENT, { detail: { mode } }));
      } catch {}
    }
  }
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'file'].includes(type);
  }
  return Boolean((el as HTMLElement).isContentEditable);
}

function resolveRemoteAction(e: KeyboardEvent): RemoteActionType | null {
  const key = e.key || '';
  const code = e.keyCode || e.which || 0;

  // D-Pad & Arrows across Web, Android TV (19-23), Tizen, webOS, FireTV
  if (key === 'ArrowUp' || key === 'Up' || code === 38 || code === 19) return 'up';
  if (key === 'ArrowDown' || key === 'Down' || code === 40 || code === 20) return 'down';
  if (key === 'ArrowLeft' || key === 'Left' || code === 37 || code === 21) return 'left';
  if (key === 'ArrowRight' || key === 'Right' || code === 39 || code === 22) return 'right';

  // Center / OK / Select
  if (
    key === 'Enter' ||
    key === 'Select' ||
    key === 'Accept' ||
    code === 13 ||
    code === 23 ||
    code === 66
  ) {
    return 'select';
  }

  // Back across Android TV (4), Tizen (10009), webOS (461), HbbTV/Opera TV (65385), Browser (Escape / GoBack)
  if (
    key === 'Escape' ||
    key === 'BrowserBack' ||
    key === 'GoBack' ||
    key === 'XF86Back' ||
    code === 4 ||
    code === 10009 ||
    code === 461 ||
    code === 65385
  ) {
    return 'back';
  }

  if (key === 'Backspace' && !isEditableElement(document.activeElement)) {
    return 'back';
  }

  // Media Transport Keys across Smart TV remotes & Media Keyboards
  if (key === 'MediaPlayPause' || code === 179) return 'play-pause';
  if (key === 'MediaPlay' || code === 415) return 'play';
  if (key === 'MediaPause' || code === 19) return 'pause';
  if (key === 'MediaStop' || code === 413 || code === 178) return 'stop';
  if (key === 'MediaFastForward' || code === 417 || code === 228) return 'seek-forward';
  if (key === 'MediaRewind' || code === 412 || code === 227) return 'seek-backward';
  if (key === 'MediaTrackNext' || key === 'ChannelUp' || code === 176 || code === 425 || code === 427) {
    return 'next';
  }
  if (key === 'MediaTrackPrevious' || key === 'ChannelDown' || code === 177 || code === 424 || code === 428) {
    return 'prev';
  }

  // Menu, Info & TV Color Keys
  if (key === 'ContextMenu' || code === 93 || code === 82) return 'menu';
  if (key === 'Info' || code === 457) return 'info';
  if (key === 'ColorF0Red' || code === 403) return 'color-red';
  if (key === 'ColorF1Green' || code === 404) return 'color-green';
  if (key === 'ColorF2Yellow' || code === 405) return 'color-yellow';
  if (key === 'ColorF3Blue' || code === 406) return 'color-blue';

  return null;
}

function getActiveModalScope(): HTMLElement {
  // If a dialog/modal overlay is open on top, restrict spatial navigation inside it!
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], [data-tv-scope="modal"]'),
  ).filter((el) => {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.getBoundingClientRect().width > 20;
  });

  if (dialogs.length > 0) {
    return dialogs[dialogs.length - 1];
  }
  return document.body;
}

function isElementVisibleAndFocusable(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  if (el.tabIndex === -1 && !el.classList.contains('cursor-pointer') && !el.dataset.tvFocusable) {
    return false;
  }
  if (el.closest('[inert], [aria-hidden="true"]')) return false;

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  if (style.pointerEvents === 'none') return false;

  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  if (rect.bottom < -400 || rect.top > window.innerHeight + 1200) {
    // Allow elements reasonably close vertically for page scrolling, exclude hidden off-screen tabs
    const tag = el.tagName.toLowerCase();
    if (tag === 'div' && el.closest('[data-inactive-tab="true"]')) return false;
  }
  return true;
}

function getFocusableCandidates(scope: HTMLElement): HTMLElement[] {
  const selector = [
    'button:not(:disabled)',
    'a[href]',
    'input:not([type="hidden"]):not(:disabled)',
    'select:not(:disabled)',
    'textarea:not(:disabled)',
    '[role="button"]',
    '[tabindex]:not([tabindex="-1"])',
    '[data-tv-focusable="true"]',
    '.cursor-pointer',
  ].join(', ');

  const rawList = Array.from(scope.querySelectorAll<HTMLElement>(selector));
  const visible = rawList.filter(isElementVisibleAndFocusable);

  // Filter out outer container wrappers if they wrap a single full-card button without adding separate target value
  const set = new Set<HTMLElement>(visible);
  return visible.filter((el) => {
    // Skip giant layout wrappers marked cursor-pointer accidentally
    const rect = el.getBoundingClientRect();
    if (rect.width > window.innerWidth * 0.92 && rect.height > window.innerHeight * 0.72 && el.tagName === 'DIV') {
      return false;
    }
    // If an outer `.cursor-pointer` div wraps multiple real `<button>` children inside it, keep both unless its only purpose is wrapping a single identical button
    if (el.tagName === 'DIV' && !el.hasAttribute('tabindex') && !el.dataset.tvFocusable) {
      const childBtn = el.querySelector<HTMLElement>('button, a[href]');
      if (childBtn && set.has(childBtn)) {
        const cRect = childBtn.getBoundingClientRect();
        if (Math.abs(cRect.width - rect.width) < 12 && Math.abs(cRect.height - rect.height) < 12) {
          return false;
        }
      }
    }
    return true;
  });
}

function ensureFocusableTabIndex(el: HTMLElement): void {
  if (!el.hasAttribute('tabindex') && !['button', 'a', 'input', 'select', 'textarea'].includes(el.tagName.toLowerCase())) {
    el.setAttribute('tabindex', '0');
  }
}

function focusCandidate(target: HTMLElement): void {
  ensureFocusableTabIndex(target);
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }
  try {
    target.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  } catch {
    target.scrollIntoView();
  }
}

function findNextSpatialTarget(
  current: HTMLElement,
  direction: 'up' | 'down' | 'left' | 'right',
  candidates: HTMLElement[],
): HTMLElement | null {
  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;
  const curScrollParent = current.closest('.overflow-x-auto, .overflow-x-scroll');

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const cand of candidates) {
    if (cand === current) continue;
    // Skip ancestor/descendant self-focus noise on vertical/horizontal moves
    if (current.contains(cand) && direction !== 'down' && direction !== 'right') continue;

    const r = cand.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;

    const dx = cx - curCx;
    const dy = cy - curCy;

    let isInDirection = false;
    let primary = 0;
    let secondary = 0;
    let alignedBonus = 0;

    if (direction === 'left') {
      isInDirection = dx < -6 && r.left < curRect.left + 4;
      primary = -dx;
      secondary = Math.abs(dy);
      const overlapY = Math.min(curRect.bottom, r.bottom) - Math.max(curRect.top, r.top);
      if (overlapY > 4) alignedBonus = -180;
    } else if (direction === 'right') {
      isInDirection = dx > 6 && r.right > curRect.right - 4;
      primary = dx;
      secondary = Math.abs(dy);
      const overlapY = Math.min(curRect.bottom, r.bottom) - Math.max(curRect.top, r.top);
      if (overlapY > 4) alignedBonus = -180;
    } else if (direction === 'up') {
      isInDirection = dy < -6 && r.top < curRect.top + 4;
      primary = -dy;
      secondary = Math.abs(dx);
      const overlapX = Math.min(curRect.right, r.right) - Math.max(curRect.left, r.left);
      if (overlapX > 4) alignedBonus = -160;
    } else if (direction === 'down') {
      isInDirection = dy > 6 && r.bottom > curRect.bottom - 4;
      primary = dy;
      secondary = Math.abs(dx);
      const overlapX = Math.min(curRect.right, r.right) - Math.max(curRect.left, r.left);
      if (overlapX > 4) alignedBonus = -160;
    }

    if (!isInDirection) continue;

    // Strongly prefer staying inside the same horizontal strip when pressing Left/Right
    let sameRowStripBonus = 0;
    if ((direction === 'left' || direction === 'right') && curScrollParent) {
      if (curScrollParent.contains(cand)) {
        sameRowStripBonus = -260;
      }
    }

    const score = primary + secondary * 2.45 + alignedBonus + sameRowStripBonus;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
}

export function dispatchRemoteActionEvent(detail: RemoteActionDetail): boolean {
  if (typeof window === 'undefined') return false;
  const ev = new CustomEvent<RemoteActionDetail>(REMOTE_ACTION_EVENT, {
    detail,
    cancelable: true,
  });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

export function initTvRemoteNavigation(): void {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;

  // Set initial input mode based on pointer/TV hardware
  const isTvInitial = document.documentElement.dataset.device === 'tv';
  setInputMode(isTvInitial ? 'remote' : 'pointer');

  window.addEventListener(
    'pointermove',
    (ev) => {
      if (ev.pointerType === 'touch') setInputMode('touch');
      else if (ev.pointerType === 'mouse' && document.documentElement.dataset.device !== 'tv') {
        setInputMode('pointer');
      }
    },
    { passive: true },
  );

  window.addEventListener(
    'touchstart',
    () => setInputMode('touch'),
    { passive: true },
  );

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const action = resolveRemoteAction(e);
    const isTvDevice = document.documentElement.dataset.device === 'tv';
    const code = e.keyCode || e.which || 0;
    const isDedicatedTvKey =
      [19, 20, 21, 22, 23, 66, 4, 10009, 461, 65385, 424, 425, 427, 428, 403, 404, 405, 406, 457].includes(code) ||
      /^(Select|Accept|BrowserBack|GoBack|XF86Back|ChannelUp|ChannelDown|ColorF[0-3]|Info)$/i.test(e.key || '');

    if (!action) {
      if (e.key === 'Tab') {
        setInputMode(isTvDevice ? 'remote' : 'keyboard');
        return;
      }
      if (!isEditableElement(document.activeElement)) {
        if (e.key === 'Home') {
          setInputMode(isTvDevice ? 'remote' : 'keyboard');
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        if (e.key === 'End') {
          setInputMode(isTvDevice ? 'remote' : 'keyboard');
          e.preventDefault();
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
          return;
        }
        if (e.key === ' ' && document.activeElement && document.activeElement !== document.body) {
          const el = document.activeElement as HTMLElement;
          const tag = el.tagName.toLowerCase();
          if (tag !== 'button' && tag !== 'a' && tag !== 'video' && (el.getAttribute('role') === 'button' || el.dataset.tvFocusable === 'true' || el.classList.contains('cursor-pointer'))) {
            setInputMode(isTvDevice ? 'remote' : 'keyboard');
            e.preventDefault();
            el.click();
            return;
          }
        }
      }
      return;
    }

    setInputMode(isTvDevice || isDedicatedTvKey ? 'remote' : 'keyboard');

    const active = document.activeElement as HTMLElement | null;
    const isArrow = action === 'up' || action === 'down' || action === 'left' || action === 'right';
    const isMediaOrSystem =
      action === 'back' ||
      action === 'play-pause' ||
      action === 'play' ||
      action === 'pause' ||
      action === 'stop' ||
      action === 'seek-forward' ||
      action === 'seek-backward' ||
      action === 'next' ||
      action === 'prev' ||
      action === 'menu' ||
      action === 'info' ||
      action.startsWith('color-');

    // Broadcast high-level remote actions so WatchView / MangaReaderView / Banners can consume them first
    if (
      isMediaOrSystem ||
      (isArrow && active?.closest('[data-tv-trap-arrows="true"]')) ||
      (action === 'select' && active?.hasAttribute('data-tv-trap-arrows'))
    ) {
      const handled = dispatchRemoteActionEvent({
        action,
        key: e.key || '',
        keyCode: e.keyCode || e.which || 0,
        originalEvent: e,
      });
      if (handled) {
        e.preventDefault();
        return;
      }
    }

    // Handle Back fallback when no overlay/player intercepted it
    if (action === 'back') {
      if (isEditableElement(active)) {
        // Blur input first before navigating back
        active?.blur();
        e.preventDefault();
        return;
      }
      // Close topmost open modal/dialog first via close button or backdrop click
      const dialogs = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], [data-tv-scope="modal"]'),
      ).filter((el) => {
        const st = window.getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && el.getBoundingClientRect().width > 20;
      });
      if (dialogs.length > 0) {
        const topDialog = dialogs[dialogs.length - 1];
        const closeBtn = topDialog.querySelector<HTMLElement>('[data-tv-back="true"], button[aria-label*="إغلاق"], button[aria-label*="close" i]');
        if (closeBtn && isElementVisibleAndFocusable(closeBtn)) {
          e.preventDefault();
          closeBtn.click();
          return;
        }
      }
      // Try closing topmost visible back button
      const backBtn = document.querySelector<HTMLElement>('[data-tv-back="true"]');
      if (backBtn && isElementVisibleAndFocusable(backBtn)) {
        e.preventDefault();
        backBtn.click();
        return;
      }
      if (window.history.length > 1) {
        e.preventDefault();
        window.history.back();
      }
      return;
    }

    // Handle Center/OK/Enter on non-native clickable cards (div.cursor-pointer, [role="button"], etc.)
    if (action === 'select') {
      if (!active || active === document.body) {
        return;
      }
      if (isEditableElement(active)) {
        // Let Enter submit forms or trigger search natively
        return;
      }
      const tag = active.tagName.toLowerCase();
      const keyCode = e.keyCode || e.which || 0;
      if (tag !== 'button' && tag !== 'a') {
        e.preventDefault();
        active.click();
        return;
      }
      // Android DPAD_CENTER (keyCode 23) does not always trigger click on <button> inside WebViews
      if (keyCode === 23) {
        e.preventDefault();
        active.click();
        return;
      }
      return;
    }

    if (!isArrow) return;

    // Allow natural cursor movement inside text fields except Up/Down leaving single-line input
    if (isEditableElement(active)) {
      const tag = active?.tagName.toLowerCase();
      if (action === 'left' || action === 'right' || tag === 'textarea' || tag === 'select') {
        return;
      }
    }

    // Range sliders should step horizontally on Left/Right
    if (
      active?.tagName.toLowerCase() === 'input' &&
      (active as HTMLInputElement).type === 'range' &&
      (action === 'left' || action === 'right')
    ) {
      return;
    }

    const scope = getActiveModalScope();
    const candidates = getFocusableCandidates(scope);
    if (candidates.length === 0) return;

    // If nothing focused yet, focus first item inside main/scope
    if (!active || active === document.body || !scope.contains(active)) {
      const firstInMain =
        candidates.find((c) => c.closest('main')) || candidates[0];
      if (firstInMain) {
        e.preventDefault();
        focusCandidate(firstInMain);
      }
      return;
    }

    const next = findNextSpatialTarget(active, action, candidates);
    if (next) {
      e.preventDefault();
      focusCandidate(next);
    } else if (action === 'down' || action === 'up') {
      // Gentle page scroll fallback when user reaches top/bottom edge
      e.preventDefault();
      window.scrollBy({
        top: action === 'down' ? 220 : -220,
        behavior: 'smooth',
      });
    }
  });

  // Mouse ergonomic enhancements: Shift+Wheel scrolls horizontal shelves smoothly on desktop
  window.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (!e.shiftKey || Math.abs(e.deltaY) < 1) return;
      const target = e.target as HTMLElement | null;
      const horiz = target?.closest('.overflow-x-auto, .overflow-x-scroll') as HTMLElement | null;
      if (!horiz || horiz.scrollWidth <= horiz.clientWidth + 4) return;
      e.preventDefault();
      horiz.scrollBy({ left: e.deltaY, behavior: 'auto' });
    },
    { passive: false },
  );
}
