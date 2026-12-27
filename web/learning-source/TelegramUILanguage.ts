import { useEffect, useState } from 'react';

export type TelegramUILanguage = 'my' | 'zh';

// v2 intentionally resets the release default to Burmese once; future user choices persist normally.
export const UI_LANGUAGE_KEY = 'talkami_tg_ui_language_v2';
export const UI_LANGUAGE_EVENT = 'talkami:ui-language-change';
export const DEFAULT_TELEGRAM_UI_LANGUAGE: TelegramUILanguage = 'my';

export function readTelegramUILanguage(): TelegramUILanguage {
  try {
    return localStorage.getItem(UI_LANGUAGE_KEY) === 'zh' ? 'zh' : DEFAULT_TELEGRAM_UI_LANGUAGE;
  } catch (_) {
    return DEFAULT_TELEGRAM_UI_LANGUAGE;
  }
}

export function writeTelegramUILanguage(language: TelegramUILanguage): void {
  const next: TelegramUILanguage = language === 'zh' ? 'zh' : 'my';
  try {
    localStorage.setItem(UI_LANGUAGE_KEY, next);
  } catch (_) {
    // Restricted WebViews may block storage; the current tab still updates.
  }

  try {
    document.documentElement.lang = next === 'my' ? 'my' : 'zh-CN';
    document.documentElement.dataset.talkamiLanguage = next;
  } catch (_) {
    // DOM may not be available during tests.
  }

  try {
    window.dispatchEvent(new CustomEvent(UI_LANGUAGE_EVENT, { detail: { language: next } }));
  } catch (_) {
    try {
      window.dispatchEvent(new Event(UI_LANGUAGE_EVENT));
    } catch (_) {
      // Storage remains the source of truth even on very old WebViews.
    }
  }
}

export function ensureTelegramUILanguageDefault(): TelegramUILanguage {
  let value = readTelegramUILanguage();
  try {
    const stored = localStorage.getItem(UI_LANGUAGE_KEY);
    if (stored !== 'my' && stored !== 'zh') {
      value = DEFAULT_TELEGRAM_UI_LANGUAGE;
      localStorage.setItem(UI_LANGUAGE_KEY, value);
    }
  } catch (_) {
    value = DEFAULT_TELEGRAM_UI_LANGUAGE;
  }
  try {
    document.documentElement.lang = value === 'my' ? 'my' : 'zh-CN';
    document.documentElement.dataset.talkamiLanguage = value;
  } catch (_) {
    // Ignore DOM setup differences.
  }
  return value;
}

export function useTelegramUILanguage(): TelegramUILanguage {
  const [language, setLanguage] = useState<TelegramUILanguage>(() => ensureTelegramUILanguageDefault());

  useEffect(() => {
    const sync = () => setLanguage(readTelegramUILanguage());
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<{ language?: TelegramUILanguage }>).detail?.language;
      setLanguage(next ? (next === 'zh' ? 'zh' : 'my') : readTelegramUILanguage());
    };

    window.addEventListener('storage', sync);
    window.addEventListener(UI_LANGUAGE_EVENT, onCustom as EventListener);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(UI_LANGUAGE_EVENT, onCustom as EventListener);
    };
  }, []);

  return language;
}

export function uiText(language: TelegramUILanguage, zh: string, my: string): string {
  return language === 'zh' ? zh : my;
}
