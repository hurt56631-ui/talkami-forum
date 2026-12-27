import type { LearningWord, SpeakingPhrase } from './TelegramLearningContent';

export type SavedWordFavorite = {
  key: string;
  packId: string;
  packTitle: string;
  savedAt: number;
  word: LearningWord;
};

export type SavedSpeakingFavorite = {
  key: string;
  packId: string;
  packTitle: string;
  savedAt: number;
  phrase: SpeakingPhrase & Record<string, any>;
};

const WORDS_KEY = 'talkami_tg_word_favorites_v1';
const SPEAKING_KEY = 'talkami_tg_speaking_favorites_v1';
const FAVORITES_EVENT = 'talkami-learning-favorites-changed';

function readArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function writeArray<T>(key: string, value: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(FAVORITES_EVENT, { detail: { key } }));
  } catch (_) {
    // Local-only convenience; ignore storage quota/private mode failures.
  }
}

export function favoriteWordKey(packId: string, word: Pick<LearningWord, 'id' | 'hanzi'>): string {
  return `${packId}::${String(word.id || word.hanzi)}`;
}

export function favoriteSpeakingKey(packId: string, phrase: Pick<SpeakingPhrase, 'id' | 'text'>): string {
  return `${packId}::${String(phrase.id || phrase.text)}`;
}

export function readWordFavorites(): SavedWordFavorite[] {
  return readArray<SavedWordFavorite>(WORDS_KEY)
    .filter((item) => item && item.word?.hanzi)
    .sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
}

export function isWordFavorite(packId: string, word: LearningWord): boolean {
  const key = favoriteWordKey(packId, word);
  return readWordFavorites().some((item) => item.key === key);
}

export function setWordFavorite(
  packId: string,
  packTitle: string,
  word: LearningWord,
  favorite: boolean,
): SavedWordFavorite[] {
  const key = favoriteWordKey(packId, word);
  const current = readWordFavorites().filter((item) => item.key !== key);
  if (favorite) {
    current.unshift({
      key,
      packId,
      packTitle,
      savedAt: Date.now(),
      word: JSON.parse(JSON.stringify(word)),
    });
  }
  writeArray(WORDS_KEY, current);
  return current;
}

export function readSpeakingFavorites(): SavedSpeakingFavorite[] {
  return readArray<SavedSpeakingFavorite>(SPEAKING_KEY)
    .filter((item) => item && item.phrase?.text)
    .sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
}

export function isSpeakingFavorite(packId: string, phrase: SpeakingPhrase): boolean {
  const key = favoriteSpeakingKey(packId, phrase);
  return readSpeakingFavorites().some((item) => item.key === key);
}

export function setSpeakingFavorite(
  packId: string,
  packTitle: string,
  phrase: SpeakingPhrase & Record<string, any>,
  favorite: boolean,
): SavedSpeakingFavorite[] {
  const key = favoriteSpeakingKey(packId, phrase);
  const current = readSpeakingFavorites().filter((item) => item.key !== key);
  if (favorite) {
    current.unshift({
      key,
      packId,
      packTitle,
      savedAt: Date.now(),
      phrase: JSON.parse(JSON.stringify(phrase)),
    });
  }
  writeArray(SPEAKING_KEY, current);
  return current;
}

export function subscribeLearningFavorites(listener: () => void): () => void {
  const handler = () => listener();
  window.addEventListener(FAVORITES_EVENT, handler as EventListener);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(FAVORITES_EVENT, handler as EventListener);
    window.removeEventListener('storage', handler);
  };
}
