import React from 'react';
import { browserRouterIsActive, navigateBrowserRoute } from './TalkamiBrowserRoutes';
import { stopLearningSpeech } from './TelegramLearningContent';
import { uiText, useTelegramUILanguage } from './TelegramUILanguage';
import './talkami_learning_home_button.css';

export const LEARNING_HOME_EVENT = 'talkami:learning-go-home';

export function returnToLearningHome(): void {
  // Never keep a sentence talking after its reader has disappeared.
  stopLearningSpeech();
  if (browserRouterIsActive()) navigateBrowserRoute('/');
  // Telegram / Android WebView has no browser-route mode: tell the learning
  // root to switch directly, instead of touching window.location.
  window.dispatchEvent(new Event(LEARNING_HOME_EVENT));
}

export default function TalkamiLearningHomeButton() {
  const language = useTelegramUILanguage();
  return (
    <button
      type="button"
      className="talkami-learning-home-button"
      onClick={returnToLearningHome}
      aria-label={uiText(language, '返回学习首页', 'သင်ယူမှုမူလစာမျက်နှာသို့ ပြန်မည်')}
      title={uiText(language, '学习首页', 'သင်ယူမှုမူလစာမျက်နှာ')}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
        <path d="m3 10 9-7 9 7" />
        <path d="M5.5 9.3V21h13V9.3M9.2 21v-7h5.6v7" />
      </svg>
    </button>
  );
}
