/** Vocabulary card gestures in Telegram/Android WebViews. Positive = next word. */
export function getWordSwipeStep(deltaX: number, deltaY: number, elapsedMs: number): -1 | 0 | 1 {
  if (![deltaX, deltaY, elapsedMs].every(Number.isFinite) || elapsedMs < 0 || elapsedMs > 1800) return 0;
  const x = Math.abs(deltaX);
  const y = Math.abs(deltaY);
  // Keep diagonal scrolls from switching an unrelated word.
  if (x >= 64 && x > y * 1.2) return deltaX > 0 ? 1 : -1;
  if (y >= 56 && y > x * 1.2) return deltaY > 0 ? 1 : -1;
  return 0;
}

/** Manual reading scroll while touch-action:none reserves gestures for swiping. */
export function getWordReadingScrollTop(
  initialScrollTop: number, contentHeight: number, viewportHeight: number, dragUp: number,
): number {
  const maxScroll = Math.max(0, contentHeight - viewportHeight);
  const next = initialScrollTop + dragUp;
  return Math.min(maxScroll, Math.max(0, Number.isFinite(next) ? next : initialScrollTop));
}

/** A deliberate quick flick navigates even if a long lesson can also scroll;
 * slower reading drags scroll the text instead of accidentally changing words. */
export function shouldNavigateWord(step: -1 | 0 | 1, didScroll: boolean, elapsedMs: number): boolean {
  return step !== 0 && (!didScroll || elapsedMs <= 700);
}
