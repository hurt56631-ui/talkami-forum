const SHARE_URL_ENV = (process.env.REACT_APP_TELEGRAM_MINI_APP_SHARE_URL || '').trim();
const DEFAULT_TALKAMI_MAIN_APP_SHARE_URL = 'https://t.me/TalkamiBot?startapp';

function isTelegramMiniAppDeepLink(value: string): boolean {
  return /^https:\/\/t\.me\//i.test(value) || /^tg:\/\//i.test(value);
}

function isTelegramRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const webApp = (window as any).Telegram?.WebApp;
  return Boolean(webApp && typeof webApp.initData === 'string' && webApp.initData.length > 0);
}

function currentWebShareURL(): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.parent !== window ? window.parent.location.href : window.location.href);
    // Never share a legacy-mode or session-specific browser URL.
    url.searchParams.delete('legacy');
    url.searchParams.delete('sid');
    url.hash = '';
    return url.toString();
  } catch (_) {
    return '';
  }
}

export function getMiniAppShareURL(): string {
  if (!isTelegramRuntime()) return currentWebShareURL();

  const override = SHARE_URL_ENV.trim();
  // Inside Telegram, keep sharing the Main Mini App deep link.
  if (override && isTelegramMiniAppDeepLink(override)) return override;
  return DEFAULT_TALKAMI_MAIN_APP_SHARE_URL;
}
