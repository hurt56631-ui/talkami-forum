let swipeLockCount = 0;

function telegramWebApp(): any {
  try {
    return (window as any)?.Telegram?.WebApp || null;
  } catch (_) {
    return null;
  }
}

function applyVerticalSwipeState(): void {
  const webApp = telegramWebApp();
  if (!webApp) return;

  try {
    if (swipeLockCount > 0) {
      if (typeof webApp.expand === 'function') webApp.expand();
      if (typeof webApp.disableVerticalSwipes === 'function') {
        webApp.disableVerticalSwipes();
      }
    } else if (typeof webApp.enableVerticalSwipes === 'function') {
      webApp.enableVerticalSwipes();
    }
  } catch (_) {
    // Older Telegram clients may not expose the swipe-control API.
  }
}

export function acquireTelegramVerticalSwipeLock(): () => void {
  swipeLockCount += 1;
  applyVerticalSwipeState();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    swipeLockCount = Math.max(0, swipeLockCount - 1);
    applyVerticalSwipeState();
  };
}
