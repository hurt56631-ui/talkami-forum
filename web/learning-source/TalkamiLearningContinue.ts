// Independent learning web: progress is local; no messaging account dependency.

// Learning history belongs to this login, not every account sharing a WebView.
const STORAGE_PREFIX = 'talkami_learning_continue_v1:';
const MAX_ID_LENGTH = 96;
const VALID_ID = /^[a-z0-9_.:-]+$/i;

export type LearningContinueEntry =
  | { kind: 'hsk'; level: number; courseId: string; pageId: string; updatedAt: number }
  | { kind: 'words' | 'speaking'; packID: string; updatedAt: number }
  | { kind: 'spoken-book'; zoneID: number; lessonID: string; updatedAt: number }
  | { kind: 'pinyin'; group: 'initials' | 'finals' | 'whole' | 'tones'; updatedAt: number };

export type LearningContinueInput =
  | { kind: 'hsk'; level: number; courseId: string; pageId: string }
  | { kind: 'words' | 'speaking'; packID: string }
  | { kind: 'spoken-book'; zoneID: number; lessonID: string }
  | { kind: 'pinyin'; group: 'initials' | 'finals' | 'whole' | 'tones' };

function accountKey(): string {
  try {
    const uid = '';
    // Guests and signed-in accounts must not share one stored last course.
    return STORAGE_PREFIX + (uid && uid.length <= 128 ? uid : 'guest');
  } catch (_) {
    return STORAGE_PREFIX + 'guest';
  }
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
    && value.length <= MAX_ID_LENGTH && VALID_ID.test(value);
}

function isValid(value: any): value is LearningContinueEntry {
  if (!value || typeof value !== 'object') return false;
  if (!Number.isFinite(value.updatedAt) || value.updatedAt < 1
      || value.updatedAt > Date.now() + 60_000) return false;
  if (value.kind === 'hsk') {
    return Number.isInteger(value.level) && value.level >= 1 && value.level <= 4
      && validId(value.courseId) && validId(value.pageId)
      && new RegExp('^hsk' + value.level + '_l\\d{2,3}$').test(value.courseId);
  }
  if (value.kind === 'words' || value.kind === 'speaking') {
    return validId(value.packID) && value.packID !== '__favorites__';
  }
  if (value.kind === 'spoken-book') {
    return Number.isInteger(value.zoneID) && value.zoneID >= 0 && value.zoneID <= 99
      && validId(value.lessonID);
  }
  if (value.kind === 'pinyin') {
    return ['initials', 'finals', 'whole', 'tones'].includes(value.group);
  }
  return false;
}

export function rememberLearningActivity(input: LearningContinueInput): void {
  const record = { ...input, updatedAt: Date.now() };
  if (!isValid(record)) return;
  try {
    window.localStorage.setItem(accountKey(), JSON.stringify(record));
  } catch (_) {
    // The reader works normally without localStorage (private browser mode).
  }
}

export function readLearningActivity(): LearningContinueEntry | null {
  try {
    const raw = window.localStorage.getItem(accountKey());
    if (!raw || raw.length > 1000) return null;
    const value: unknown = JSON.parse(raw);
    return isValid(value) ? value : null;
  } catch (_) {
    return null;
  }
}
