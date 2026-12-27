import { addTelegramDiagnostic } from './TelegramDiagnostics';

const ROOT_TAB_KEY = '__TALKAMI_ACTIVE_ROOT_TAB__';
const BACK_OWNER_KEY = '__TALKAMI_BACK_OWNER_V20__';
let installed = false;
let lastEdgeAt = 0;
let edgeTouchStart: { x: number; y: number; at: number } | null = null;

export function navigationStateSnapshot(): Record<string, string | number | boolean | null> {
  let state: Record<string, any> = {};
  let length = -1;
  try {
    state = window.history.state || {};
    length = window.history.length;
  } catch (_) { /* Restricted browsers can still use manual Back. */ }
  const owner = String((window as any)[BACK_OWNER_KEY] || '');
  const marker = String(state.talkamiBackMarker || '');
  // Never log full URLs, query strings, identifiers, tokens or arbitrary state.
  const scope = (value: string) => value.startsWith('talkami:') ? value.split(':')[1].slice(0, 45) : '';
  return {
    tab: String((window as any)[ROOT_TAB_KEY] || '').slice(0, 20),
    length,
    guarded: Boolean(marker),
    owner: scope(owner),
    marker: scope(marker),
    fence: Boolean(state.talkamiBrowserSafetyFenceV27),
    fence_step: typeof state.talkamiFenceStep === 'number' ? state.talkamiFenceStep : null,
    course_depth: typeof state.talkamiCourseDepth === 'string'
      ? state.talkamiCourseDepth.slice(0, 30) : null,
    visible: document.visibilityState === 'visible',
    online: navigator.onLine !== false,
  };
}

export function recordNavigationEvent(event: string, detail: Record<string, string | number | boolean | null> = {}): void {
  addTelegramDiagnostic('navigation', event, { ...navigationStateSnapshot(), ...detail });
}

export function installNavigationDiagnostics(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  recordNavigationEvent('boot_v30', {
    browser: navigator.userAgent.includes('Via') ? 'via'
      : /Chrome|CriOS/i.test(navigator.userAgent) ? 'chrome' : 'other',
    standalone: Boolean(window.matchMedia?.('(display-mode: standalone)').matches),
    navigation_kind: (() => {
      try {
        const item = window.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        return item?.type || 'unknown';
      } catch (_) { return 'unknown'; }
    })(),
  });
  window.addEventListener('popstate', () => recordNavigationEvent('popstate_capture_v30'), true);
  window.addEventListener('hashchange', () => recordNavigationEvent('hashchange_v30'));
  window.addEventListener('pagehide', (event) => recordNavigationEvent('pagehide_v30', { bfcache: event.persisted }), true);
  window.addEventListener('pageshow', (event) => recordNavigationEvent('pageshow_v30', { bfcache: event.persisted }));
  document.addEventListener('visibilitychange', () => recordNavigationEvent('visibility_v30'));
  window.addEventListener('blur', () => recordNavigationEvent('window_blur_v31'));
  window.addEventListener('focus', () => recordNavigationEvent('window_focus_v31'));
  document.addEventListener('freeze', () => recordNavigationEvent('document_freeze_v31'));
  document.addEventListener('resume', () => recordNavigationEvent('document_resume_v31'));
  window.addEventListener('online', () => recordNavigationEvent('online_v30'));
  window.addEventListener('offline', () => recordNavigationEvent('offline_v30'));
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' || event.clientX > 48 || Date.now() - lastEdgeAt < 850) return;
    lastEdgeAt = Date.now();
    recordNavigationEvent('edge_gesture_start_v30', { from_left: true });
  }, true);
  // Native browser gestures sometimes never create a pointer event, but a
  // touchstart is often delivered. Record only the left-edge gesture metadata.
  window.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    edgeTouchStart = touch.clientX <= 64
      ? { x: touch.clientX, y: touch.clientY, at: Date.now() } : null;
    if (edgeTouchStart && Date.now() - lastEdgeAt > 500) {
      lastEdgeAt = Date.now();
      recordNavigationEvent('edge_touch_start_v31', { from_left: true });
    }
  }, { passive: true, capture: true });
  window.addEventListener('touchend', (event) => {
    const start = edgeTouchStart;
    edgeTouchStart = null;
    if (!start || event.changedTouches.length !== 1) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) < 35 && Math.abs(dy) < 35) return;
    recordNavigationEvent('edge_touch_end_v31', {
      rightwards: dx > 0, horizontal: Math.abs(dx) >= Math.abs(dy), elapsed_ms: Math.min(9999, Date.now() - start.at),
    });
  }, { passive: true, capture: true });
  window.addEventListener('touchcancel', () => { edgeTouchStart = null; }, { passive: true, capture: true });
}
