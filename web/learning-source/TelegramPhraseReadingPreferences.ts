export type PhraseReadingSpeed = 0.5 | 0.6 | 0.7 | 0.8 | 0.9 | 1;
export type PhraseReadingPreferences = {
  chinese: boolean;
  myanmar: boolean;
  chineseRate: PhraseReadingSpeed;
  myanmarRate: PhraseReadingSpeed;
};

export const PHRASE_READING_RATES: PhraseReadingSpeed[] = [0.5, 0.6, 0.7, 0.8, 0.9, 1];

/** Independent short-phrase voices; global and AI teacher TTS are unchanged. */
export const CHINESE_READING_VOICES = [
  'zh-CN-XiaoyanNeural',
  'zh-CN-XiaoyouNeural',
  'zh-CN-XiaoxiaoMultilingualNeural',
  'zh-CN-Maroonallegro:DragonHDOmniLatestNeural',
] as const;
export const MYANMAR_READING_VOICES = ['my-MM-NilarNeural', 'my-MM-ThihaNeural'] as const;
export type ChineseReadingVoice = typeof CHINESE_READING_VOICES[number];
export type MyanmarReadingVoice = typeof MYANMAR_READING_VOICES[number];
export type PhraseReadingVoices = { chinese: ChineseReadingVoice; myanmar: MyanmarReadingVoice };
export const DEFAULT_PHRASE_READING_VOICES: PhraseReadingVoices = {
  chinese: 'zh-CN-XiaoyanNeural',
  myanmar: 'my-MM-NilarNeural',
};
export const PHRASE_READING_VOICE_KEY = 'talkami_phrase_reading_voices_v1';

export function normalizePhraseReadingVoices(value: any): PhraseReadingVoices {
  return {
    chinese: CHINESE_READING_VOICES.find(voice => voice === value?.chinese) || DEFAULT_PHRASE_READING_VOICES.chinese,
    myanmar: MYANMAR_READING_VOICES.find(voice => voice === value?.myanmar) || DEFAULT_PHRASE_READING_VOICES.myanmar,
  };
}
export function loadPhraseReadingVoices(): PhraseReadingVoices {
  try {
    const raw = window.localStorage.getItem(PHRASE_READING_VOICE_KEY);
    return raw ? normalizePhraseReadingVoices(JSON.parse(raw)) : { ...DEFAULT_PHRASE_READING_VOICES };
  } catch (_) {
    return { ...DEFAULT_PHRASE_READING_VOICES };
  }
}
export function savePhraseReadingVoices(value: PhraseReadingVoices): PhraseReadingVoices {
  const next = normalizePhraseReadingVoices(value);
  try { window.localStorage.setItem(PHRASE_READING_VOICE_KEY, JSON.stringify(next)); }
  catch (_) { /* Continue working in private browsing. */ }
  preferenceRevision += 1;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PHRASE_READING_EVENT));
  return next;
}

export function loadPhraseReadingPreferencesForStudy(studyLanguage: 'zh' | 'my' = 'zh'): PhraseReadingPreferences {
  if (studyLanguage === 'my') {
    try {
      // If the learner already configured the language toggles, respect them.
      if (!window.localStorage.getItem(PHRASE_READING_STORAGE_KEY)) {
        return { ...DEFAULT_PHRASE_READING_PREFERENCES, chinese: false, myanmar: true };
      }
    } catch (_) { /* use default */ }
  }
  return loadPhraseReadingPreferences();
}

export const DEFAULT_PHRASE_READING_PREFERENCES: PhraseReadingPreferences = {
  chinese: true,
  myanmar: false,
  chineseRate: 0.9,
  myanmarRate: 0.9,
};
export const PHRASE_READING_EVENT = 'talkami:phrase-reading-settings-v1';
export const PHRASE_READING_STORAGE_KEY = 'talkami_phrase_reading_settings_v1';
let preferenceRevision = 0;

export function phraseReadingPreferencesRevision(): number {
  return preferenceRevision;
}

export function normalizePhraseReadingPreferences(value: any): PhraseReadingPreferences {
  const validRate = (candidate: any, fallback: PhraseReadingSpeed): PhraseReadingSpeed => {
    const rate = Number(candidate);
    return PHRASE_READING_RATES.includes(rate as PhraseReadingSpeed) ? rate as PhraseReadingSpeed : fallback;
  };
  // A former shared rate is migrated to BOTH independently adjustable rates.
  const previousRate = validRate(value?.rate, DEFAULT_PHRASE_READING_PREFERENCES.chineseRate);
  return {
    chinese: typeof value?.chinese === 'boolean' ? value.chinese : true,
    myanmar: typeof value?.myanmar === 'boolean' ? value.myanmar : false,
    chineseRate: validRate(value?.chineseRate, previousRate),
    myanmarRate: validRate(value?.myanmarRate, previousRate),
  };
}

export function loadPhraseReadingPreferences(): PhraseReadingPreferences {
  try {
    const raw = window.localStorage.getItem(PHRASE_READING_STORAGE_KEY);
    return raw ? normalizePhraseReadingPreferences(JSON.parse(raw)) : { ...DEFAULT_PHRASE_READING_PREFERENCES };
  } catch (_) {
    return { ...DEFAULT_PHRASE_READING_PREFERENCES };
  }
}

export function savePhraseReadingPreferences(value: PhraseReadingPreferences): PhraseReadingPreferences {
  const next = normalizePhraseReadingPreferences(value);
  try { window.localStorage.setItem(PHRASE_READING_STORAGE_KEY, JSON.stringify(next)); }
  catch (_) { /* Private browsing can disable localStorage; keep this session usable. */ }
  preferenceRevision += 1;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PHRASE_READING_EVENT));
  return next;
}

/** Map each study sentence and its translation to their true audio languages. */
export function phraseReadingLanguagePair(
  studyText: string, translation: string, studyLanguage: 'zh' | 'my' = 'zh',
): { chinese: string; myanmar: string } {
  return studyLanguage === 'my'
    ? { chinese: translation, myanmar: studyText }
    : { chinese: studyText, myanmar: translation };
}

/** Read Chinese then Burmese. Check cancellation after every track. */
export async function playPhraseReadingSequence(
  chinese: string,
  myanmar: string,
  settings: PhraseReadingPreferences,
  speak: (text: string, rate: number) => Promise<boolean>,
  isCurrent: () => boolean = () => true,
): Promise<boolean> {
  const queue = [
    { text: settings.chinese ? String(chinese || '').trim() : '', rate: settings.chineseRate },
    { text: settings.myanmar ? String(myanmar || '').trim() : '', rate: settings.myanmarRate },
  ].filter((track) => Boolean(track.text));
  let playedAny = false;
  for (const { text, rate } of queue) {
    if (!isCurrent()) return false;
    let played = false;
    try { played = await speak(text, rate); } catch (_) { played = false; }
    if (!isCurrent()) return false;
    playedAny = playedAny || played;
  }
  return playedAny;
}
