import { rememberLearningActivity, readLearningActivity } from './TalkamiLearningContinue';
import TalkamiLearningHomeButton from './TalkamiLearningHomeButton';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  LearningCatalogNode,
  LearningWord,
  localizedLearningCatalogTitle,
  loadWordPack,
  loadWordsCatalog,
  stopLearningSpeech,
  speakChineseDevice,
  unlockLearningAudio,
} from './TelegramLearningContent';
import { prewarmPinyinSpellingManifest, resolvePinyinSpellingAudio } from './TelegramPinyinSpellingAudio';
import TelegramHanziStrokeModal, { prewarmHanziStroke } from './TelegramHanziStrokeModal';
import { loadDesktopImportedWordPacks, parseDesktopWordJSON, saveDesktopImportedWordPack, importDesktopWordAudioZip, readInitialImportedWordPacks, type DesktopImportedWordPack } from './TalkamiWordDesktopImport';
import TelegramWordPronunciationCompare, { WordPronunciationCompareIcon } from './TelegramWordPronunciationCompare';
import {
  playRecordedWordAudio,
  playRecordingThenSpeech,
  stopRecordedWordAudio,
  unlockRecordedWordAudio,
  playRecordedSpellingClip,
} from './TelegramWordAudio';
import { acquireTelegramVerticalSwipeLock } from './TelegramSwipeGuard';
import { uiText, useTelegramUILanguage } from './TelegramUILanguage';
import { generateChinesePinyin } from './TelegramChinesePinyin';
import { getMiniAppShareURL } from './TelegramMiniAppShare';
import {
  backBrowserRoute, browserRouterIsActive, browserRoutesEnabled, navigateBrowserRoute, wordPackPath,
} from './TalkamiBrowserRoutes';
import {
  favoriteWordKey,
  isWordFavorite,
  readWordFavorites,
  setWordFavorite,
} from './TelegramLearningFavorites';
import './telegram_word_learning.css';
import './talkami_word_centered.css';
import { getWordSwipeStep, getWordReadingScrollTop, shouldNavigateWord } from './TelegramWordSwipe';
import { installR2WordPack, isR2WordPackInstalled, r2WordPackRequiresDownload, type R2WordDownloadProgress } from './TelegramR2WordPacks';
import {
  WORD_DESKTOP_BACKGROUND_KEY, WORD_DESKTOP_BACKGROUND_IMAGE_KEY,
  WORD_DESKTOP_BACKGROUND_OPTIONS, prepareWordDesktopBackgroundImage,
  readWordDesktopBackgroundChoice, readWordDesktopBackgroundImage,
  wordDesktopBackgroundColor, type WordDesktopBackgroundChoice,
} from './TalkamiWordDesktopBackground';

type Props = {
  onBack: () => void;
  favoritesOnly?: boolean;
  registerBackHandler?: (handler: (() => boolean) | null) => void;
  routePackID?: string;
  initialWordID?: string;
  initialPackID?: string; // Telegram WebView resume does not use browser URL routes.
  catalogHeader?: React.ReactNode;
  onSelectPack?: (id: string) => void;
  onAskTutor?: (value: {id:string;cn:string;py:string;tr:string;packTitle:string;examples:unknown[]}) => void;
};

type FavoriteBackedWord = LearningWord & {
  __favorite_pack_id?: string;
  __favorite_pack_title?: string;
};

type TouchPoint = {
  x: number;
  y: number;
  at: number;
  scrollableBack: boolean;
  scrollTop: number;
  scrollBottom: number;
  didScroll: boolean;
  stageScrollable: boolean;
  stageScrollTop: number;
  inWordHead: boolean;
  fromButton: boolean;
};

type KnowledgeState = 'known' | 'learning' | 'mastered';
type KnowledgeAnswer = 'known' | 'learning';
type KnowledgeRecord = {
  state: KnowledgeState;
  knownStreak: number;
  misses: number;
  // Absolute wall-clock time for spaced reviews after a "认识" answer.
  nextReviewAt: number;
  // In-session review position for words marked "不认识".
  nextReviewStep: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14] as const;
type KnowledgeMap = Record<string, KnowledgeRecord>;
type CardMotion = 'idle' | 'leave-up' | 'leave-down' | 'enter-from-top' | 'enter-from-bottom';

// Auto-play is on by default to preserve the current learning behavior.
// This setting is local to the browser and never affects spoken pinyin.
export const WORD_AUTO_READ_KEY = 'talkami_word_auto_read_v1';
export function readWordAutoReadPreference(): boolean {
  try { return localStorage.getItem(WORD_AUTO_READ_KEY) !== '0'; }
  catch (_) { return true; }
}
export const WORD_PLAYBACK_RATE_KEY = 'talkami_tg_word_playback_rate_v1';
function clampWordPlaybackRate(rate: number): number {
  return Number.isFinite(rate) ? Math.min(1.2, Math.max(0.7, Math.round(rate * 10) / 10)) : 0.9;
}
export function readWordPlaybackRatePreference(): number {
  try { return clampWordPlaybackRate(Number(localStorage.getItem(WORD_PLAYBACK_RATE_KEY) || '0.9')); }
  catch (_) { return 0.9; }
}

type ImportedWordPack = DesktopImportedWordPack;
const readImportedWordPacks = readInitialImportedWordPacks;

function progressKey(categoryID: string): string {
  return `talkami_tg_word_progress_${categoryID}`;
}

function knowledgeKey(categoryID: string): string {
  return `talkami_tg_word_knowledge_${categoryID}`;
}

function reviewSequenceKey(categoryID: string): string {
  return `talkami_tg_word_review_sequence_${categoryID}`;
}

function buildShareText(word: LearningWord, language: 'my' | 'zh'): string {
  const isChineseUI = language === 'zh';
  const lines = [isChineseUI ? '📚 Talkami 中文单词' : '📚 Talkami တရုတ်စကားလုံး', '', word.hanzi];
  if (word.pinyin) lines.push(word.pinyin);
  if (word.phonetic_my) lines.push(`${isChineseUI ? '近似音' : 'အသံထွက်နီးစပ်မှု'}：${word.phonetic_my}`);
  if (word.burmese) lines.push(`${isChineseUI ? '缅语' : 'မြန်မာအဓိပ္ပါယ်'}：${word.burmese}`);
  if (word.english) lines.push(`English: ${word.english}`);
  if (word.collocations?.length) {
    lines.push('', `${isChineseUI ? '搭配' : 'တွဲဖက်အသုံးများ'}：${word.collocations.slice(0, 4).join(' · ')}`);
  }

  const examples = (word.examples || []).filter((item) => item?.hanzi).slice(0, 2);
  if (examples.length > 0) {
    lines.push('', isChineseUI ? '例句：' : 'ဥပမာဝါကျများ：');
    examples.forEach((example) => {
      lines.push(`• ${example.hanzi}`);
      if (example.burmese) lines.push(`  ${example.burmese}`);
    });
  }
  lines.push('', isChineseUI ? '一起学中文 · Talkami' : 'တရုတ်စာ အတူလေ့လာမယ် · Talkami');
  return lines.join('\n');
}

function legacyCopy(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch (_) {
    return false;
  }
}

function normalizeKnowledgeRecord(value: any): KnowledgeRecord | null {
  if (value === 'learning') {
    return { state: 'learning', knownStreak: 0, misses: 1, nextReviewAt: 0, nextReviewStep: 0 };
  }
  if (value === 'known') {
    return {
      state: 'known',
      knownStreak: 1,
      misses: 0,
      nextReviewAt: Date.now() + DAY_MS,
      nextReviewStep: Number.MAX_SAFE_INTEGER,
    };
  }
  if (!value || typeof value !== 'object') return null;

  const state: KnowledgeState = value.state === 'mastered'
    ? 'mastered'
    : value.state === 'known'
      ? 'known'
      : 'learning';

  const rawNextReviewAt = Number(value.nextReviewAt);
  // Before 2026-09-24 this field stored a card-count sequence rather than a timestamp.
  const legacyReviewStep = Number.isFinite(rawNextReviewAt) && rawNextReviewAt > 0 && rawNextReviewAt < 1_000_000_000_000
    ? rawNextReviewAt
    : 0;
  const nextReviewAt = Number.isFinite(rawNextReviewAt) && rawNextReviewAt >= 1_000_000_000_000
    ? rawNextReviewAt
    : state === 'known'
      ? Date.now() + DAY_MS
      : state === 'mastered'
        ? Number.MAX_SAFE_INTEGER
        : 0;
  const rawNextReviewStep = Number(value.nextReviewStep);

  return {
    state,
    knownStreak: Math.max(0, Number(value.knownStreak || 0)),
    misses: Math.max(0, Number(value.misses || 0)),
    nextReviewAt,
    nextReviewStep: Number.isFinite(rawNextReviewStep)
      ? Math.max(0, rawNextReviewStep)
      : legacyReviewStep,
  };
}

function readKnowledge(categoryID: string): KnowledgeMap {
  try {
    const raw = localStorage.getItem(knowledgeKey(categoryID));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const result: KnowledgeMap = {};
    Object.entries(parsed).forEach(([wordID, value]) => {
      const record = normalizeKnowledgeRecord(value);
      if (record) result[wordID] = record;
    });
    return result;
  } catch (_) {
    return {};
  }
}

function readReviewSequence(categoryID: string): number {
  try {
    const value = Number(localStorage.getItem(reviewSequenceKey(categoryID)) || 0);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch (_) {
    return 0;
  }
}

function FavoriteIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 20.2 10.6 19C5.4 14.4 2 11.3 2 7.5A5.3 5.3 0 0 1 7.4 2.2c1.8 0 3.5.8 4.6 2.1a6 6 0 0 1 4.6-2.1A5.3 5.3 0 0 1 22 7.5c0 3.8-3.4 6.9-8.6 11.5L12 20.2Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 16V4m0 0-4 4m4-4 4 4M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StrokeIcon() {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true">
      <path d="M79.18 282.94a32.005 32.005 0 0 0-20.24 20.24L0 480l4.69 4.69 92.89-92.89c-.66-2.56-1.57-5.03-1.57-7.8 0-17.67 14.33-32 32-32s32 14.33 32 32-14.33 32-32 32c-2.77 0-5.24-.91-7.8-1.57l-92.89 92.89L32 512l176.82-58.94a31.983 31.983 0 0 0 20.24-20.24l33.07-84.07-98.88-98.88-84.07 33.07zM369.25 28.32L186.14 227.81l97.85 97.85 199.49-183.11C568.4 67.48 443.73-55.94 369.25 28.32z" />
    </svg>
  );
}

function SpeakerSmallIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 10v4h3.7l4.6 3.6V6.4L8.2 10H4.5Z" fill="currentColor" />
      <path d="M16 9c1 .8 1.6 1.7 1.6 3s-.6 2.2-1.6 3M18.7 6.8c1.7 1.4 2.7 3.1 2.7 5.2s-1 3.8-2.7 5.2" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

function WordSettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3h4l.6 2.3c.6.2 1.1.5 1.6.9l2.3-.8 2 3.4-1.8 1.6a8.1 8.1 0 0 1 0 3.2l1.8 1.6-2 3.4-2.3-.8c-.5.4-1 .7-1.6.9L14 21h-4l-.6-2.3c-.6-.2-1.1-.5-1.6-.9l-2.3.8-2-3.4 1.8-1.6a8.1 8.1 0 0 1 0-3.2L3.5 8.8l2-3.4 2.3.8c.5-.4 1-.7 1.6-.9L10 3Z" />
      <circle cx="12" cy="12" r="3.1" />
    </svg>
  );
}

/* Kept exported because the short-phrase reader reuses the same speaker glyph. */
export function LearningSpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M4 10v4h4l5 4V6l-5 4H4z" fill="currentColor" />
      <path d="M16 9.2c1 .7 1.6 1.6 1.6 2.8s-.6 2.1-1.6 2.8M18.2 6.8c1.8 1.3 2.8 3 2.8 5.2s-1 3.9-2.8 5.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

// Pure CSS illustrated covers: no external images, no extra network requests.
const PRACTICAL_WORD_COVER_SYMBOLS = [
  '💬', '⏰', '👥', '🍜',
  '🏠', '👕', '🛒', '🚌',
  '🏭', '🩺', '📚', '📱',
  '🎭', '📄', '🌿', '⚡',
] as const;

// A single, bounded symbol per deck. Its accessible name is the localized title.
function deckSymbol(id: string) {
  const hsk = /^hsk([1-4])(?:_(upper|lower))?_3_0$/.exec(id);
  if (hsk) return {tone: Number(hsk[1]), mark: hsk[1]};
  const index = Number(/^practical_v5_(\d+)$/.exec(id)?.[1]);
  return {tone: index % 4 + 1 || 1, mark: PRACTICAL_WORD_COVER_SYMBOLS[index-1] || '文'};
}

// The cursor is a position, never an assertion that previous words were mastered.
function deckPosition(node: LearningCatalogNode) {
  try {
    const raw = localStorage.getItem(progressKey(node.id));
    if (raw == null) return 0;
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 0 && n < (node.item_count || 0)) return n + 1;
  } catch (_) { /* optional storage */ }
  return 0;
}

export default function TelegramWordLearning({ onBack, favoritesOnly = false, registerBackHandler, routePackID, initialPackID, initialWordID, catalogHeader, onSelectPack, onAskTutor }: Props) {
  const uiLanguage = useTelegramUILanguage();
  const L = (zh: string, my: string) => uiText(uiLanguage, zh, my);
  const catalogTitle = (node: LearningCatalogNode) => localizedLearningCatalogTitle(node, uiLanguage);
  // A separate browser window keeps the stream source portrait without changing
  // the normal desktop reader or any Telegram/mobile layout.
  const portraitLive = typeof window !== 'undefined' && browserRoutesEnabled()
    && new URLSearchParams(window.location.search).get('talkami_word_live') === '1';
  // The library iframe stays mounted while another document displays a pack.
  const [, refreshLibrary] = useState(0);
  useEffect(() => {
    if (initialPackID || favoritesOnly) return;
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('talkami_tg_word_progress_') || e.key.startsWith('talkami_learning_continue_v1:')) {
        refreshLibrary(v=>v+1);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [initialPackID, favoritesOnly]);
  const recent = readLearningActivity();
  const [categories, setCategories] = useState<LearningCatalogNode[]>(() => readImportedWordPacks().map((item) => item.node));
  const resumeDeck = recent?.kind === 'words' ? categories.find(n => n.id === recent.packID) : null;
  const [category, setCategory] = useState<LearningCatalogNode | null>(null);
  const [words, setWords] = useState<LearningWord[]>([]);
  const [practicalSearch, setPracticalSearch] = useState('');
  const [practicalShowPhonetic, setPracticalShowPhonetic] = useState(false);

  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [spelling, setSpelling] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoReadEnabled, setAutoReadEnabled] = useState(readWordAutoReadPreference);
  const [playbackRate, setPlaybackRate] = useState(readWordPlaybackRatePreference);
  const [desktopBackground, setDesktopBackground] = useState<WordDesktopBackgroundChoice>(readWordDesktopBackgroundChoice);
  const [desktopBackgroundImage, setDesktopBackgroundImage] = useState(readWordDesktopBackgroundImage);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [knowledge, setKnowledge] = useState<KnowledgeMap>({});
  const [reviewSequence, setReviewSequence] = useState(0);
  const [cardMotion, setCardMotion] = useState<CardMotion>('idle');
  const [strokeOpen, setStrokeOpen] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [generatedPinyin, setGeneratedPinyin] = useState<Record<string, string>>({});
  const [importedPacks, setImportedPacks] = useState<ImportedWordPack[]>(() => readImportedWordPacks());
  const [desktopImportBusy, setDesktopImportBusy] = useState(false);
  const desktopImportJSONFile = useRef<HTMLInputElement | null>(null);
  const desktopImportAudioFile = useRef<HTMLInputElement | null>(null);
  const [desktopAudioPackID, setDesktopAudioPackID] = useState('');
  const [pronunciationOpen, setPronunciationOpen] = useState(false);
  const [activeCollocationIndex, setActiveCollocationIndex] = useState<number | null>(null);
  const [activeExampleIndex, setActiveExampleIndex] = useState<number | null>(null);
  const [downloadPack, setDownloadPack] = useState<LearningCatalogNode | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<R2WordDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadPaused, setDownloadPaused] = useState(false);
  const downloadController = useRef<AbortController | null>(null);

  const desktopBackgroundFile = useRef<HTMLInputElement | null>(null);
  const touchStart = useRef<TouchPoint | null>(null);
  const wordScrollRef = useRef<HTMLDivElement | null>(null);
  const restoringScrollRef = useRef(false);
  const mouseDragStart = useRef<{ x: number; y: number; at: number } | null>(null);
  const desktopWheelRef = useRef({ distance: 0, lastAt: 0, switchedAt: 0 });
  const suppressFlipClick = useRef(false);
  const toastTimer = useRef<number | null>(null);
  const motionTimer = useRef<number | null>(null);
  const enterTimer = useRef<number | null>(null);
  const reviewAdvanceTimer = useRef<number | null>(null);
  const spellingRun = useRef(0);
  const spellingAudio = useRef<HTMLAudioElement | null>(null);
  const cancelSpellingAudio = useRef<(() => void) | null>(null);
  const packRequestRef = useRef(0);
  const appliedBrowserPackRef = useRef<string | null>(null);
  const internalBackRef = useRef<() => boolean>(() => false);

  // Cancel both phases when leaving a pack: an old timer must not advance
  // a newly opened category after the user goes back or changes lessons.
  const stopCardTransition = () => {
    if (motionTimer.current !== null) {
      window.clearTimeout(motionTimer.current);
      motionTimer.current = null;
    }
    if (enterTimer.current !== null) {
      window.clearTimeout(enterTimer.current);
      enterTimer.current = null;
    }
    setCardMotion('idle');
  };

  useEffect(() => {
    if (favoritesOnly) {
      const saved = readWordFavorites();
      const list = saved.map((item) => ({
        ...item.word,
        __favorite_pack_id: item.packId,
        __favorite_pack_title: item.packTitle,
      } as FavoriteBackedWord));
      setCategory({ id: '__favorites__', title: '单词收藏' });
      setWords(list);
      // Favorite packs can contain the same numeric word IDs.
      const favoriteKnowledge: KnowledgeMap = {};
      const favoritesSequence = readReviewSequence('__favorites__');
      saved.forEach((item) => {
        const record = readKnowledge(item.packId)[String(item.word.id)];
        if (record) {
          favoriteKnowledge[favoriteWordKey(item.packId, item.word)] = record.state === 'learning'
            ? { ...record, nextReviewStep: favoritesSequence }
            : record;
        }
      });
      setKnowledge(favoriteKnowledge);
      setReviewSequence(favoritesSequence);
      let favoriteIndex = 0;
      try { favoriteIndex = Number(localStorage.getItem(progressKey('__favorites__')) || 0); }
      catch (_) { /* browser storage is optional */ }
      setIndex(Number.isFinite(favoriteIndex) ? Math.max(0, Math.min(list.length - 1, favoriteIndex)) : 0);
      setLoading(false);
      if (list.length === 0) setError(L('还没有收藏单词', 'စကားလုံး မသိမ်းရသေးပါ'));
      return;
    }

    let cancelled = false;
    Promise.all([loadWordsCatalog(), loadDesktopImportedWordPacks()])
      .then(([catalog, locals]) => {
        if (!cancelled) {
          setImportedPacks(locals);
          setCategories([...locals.map((item) => item.node), ...(catalog.items || [])]);
        }
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || L('单词目录加载失败', 'စကားလုံးစာရင်း ဖွင့်မရပါ'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [favoritesOnly]);

  useEffect(() => () => {
    downloadController.current?.abort();
    packRequestRef.current += 1;
    spellingRun.current += 1;
    stopLearningSpeech();
    stopRecordedWordAudio();
    cancelSpellingAudio.current?.();
    cancelSpellingAudio.current = null;
    try { spellingAudio.current?.pause(); } catch (_) { /* noop */ }
    spellingAudio.current = null;
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    if (motionTimer.current != null) window.clearTimeout(motionTimer.current);
    if (enterTimer.current != null) window.clearTimeout(enterTimer.current);
    if (reviewAdvanceTimer.current != null) window.clearTimeout(reviewAdvanceTimer.current);
  }, []);

  useEffect(() => {
    if (!category) return undefined;
    return acquireTelegramVerticalSwipeLock();
  }, [category?.id]);

  // The learning tab is kept mounted when a user switches to chat. Restore
  // Telegram's own colors when this particular reader is hidden; re-apply
  // white when returning to a previously opened word pack.
  useEffect(() => {
    if (!category) return undefined;
    const webApp = (window as any).Telegram?.WebApp;
    if (!webApp?.initData) return undefined;
    const section = document.querySelector('.tg-shell-content-learn') as HTMLElement | null;
    const fallback = String(webApp.themeParams?.bg_color || '#ffffff');
    const readerColor = webApp.colorScheme === 'dark' ? '#17273a' : '#ffffff';
    let lastApplied: 'reader' | 'theme' | '' = '';
    const setColors = (color: string) => {
      try {
        webApp.setBackgroundColor?.(color);
        webApp.setHeaderColor?.(color);
      } catch (_) { /* Telegram colors are optional. */ }
    };
    const syncColors = () => {
      const isVisible = Boolean(section && !section.hidden);
      if (isVisible && lastApplied !== 'reader') {
        setColors(readerColor); lastApplied = 'reader';
      } else if (!isVisible && lastApplied === 'reader') {
        // Chat owns its own immersive header; do not overwrite it when it
        // is already open while the learning tab is becoming hidden.
        if (!document.querySelector('.tg-shell-content-chat:not([hidden]) .tg-chat-host.tg-chat-detail-open')) {
          setColors(fallback);
        }
        lastApplied = 'theme';
      }
    };
    const observer = new MutationObserver(syncColors);
    if (section) observer.observe(section, { attributes: true, attributeFilter: ['hidden'] });
    syncColors();
    return () => {
      observer.disconnect();
      if (lastApplied === 'reader') setColors(fallback);
    };
  }, [category?.id]);

  const stopSpelling = () => {
    spellingRun.current += 1;
    cancelSpellingAudio.current?.();
    cancelSpellingAudio.current = null;
    try { spellingAudio.current?.pause(); } catch (_) { /* noop */ }
    spellingAudio.current = null;
    setSpelling(false);
  };

  const stopAllWordAudio = () => {
    stopSpelling();
    stopLearningSpeech();
    stopRecordedWordAudio();
    setActiveCollocationIndex(null);
    setActiveExampleIndex(null);
  };


  const playWordChinese = async (currentWord: LearningWord, rate = 0.9, automatic = false): Promise<boolean> => {
    const runID = spellingRun.current;
    return playRecordingThenSpeech(
      () => playRecordedWordAudio(currentWord, rate),
      () => {
        const tts = (window as any).TalkamiLibreTTS;
        // Opening a pack must not trigger a first-time model download.
        if (automatic && tts?.localSelected?.() && tts.status?.().phase !== 'ready') return Promise.resolve(false);
        return speakChineseDevice(currentWord.hanzi, rate);
      },
      () => runID === spellingRun.current,
    );
  };

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null;
      setToast('');
    }, 1800);
  };

  const openCategory = async (node: LearningCatalogNode, fromBrowserRoute = false, textOnly = false) => {
    // Prime playback permission from the pack tap without fetching any word audio.
    // The visible front card may then auto-read; spelling remains tap-only.
    unlockRecordedWordAudio();
    unlockLearningAudio();
    prewarmPinyinSpellingManifest();
    // Start small stroke dependencies while the selected word pack loads.
    void prewarmHanziStroke();
    setLoading(true);
    setError('');
    stopCardTransition();
    setStrokeOpen(false);
    setSettingsOpen(false);
    saveWordScroll();
    stopAllWordAudio();
    if (reviewAdvanceTimer.current != null) {
      window.clearTimeout(reviewAdvanceTimer.current);
      reviewAdvanceTimer.current = null;
    }
    const requestID = ++packRequestRef.current;
    try {
      const local = importedPacks.find((item) => item.node.id === node.id);
      const data = local?.words.map((item) => ({
        ...item,
        __imported_local_word: true,
        __imported_pack_id: String(node.id),
      })) || await loadWordPack(node, (enrichedWords) => {
        if (packRequestRef.current !== requestID) return;
        const enriched = enrichedWords.filter((item) => item && item.hanzi);
        if (enriched.length) setWords(enriched);
      });
      if (packRequestRef.current !== requestID) return;
      const safe = Array.isArray(data) ? data.filter((item) => item && item.hanzi) : [];
      if (safe.length === 0) throw new Error(L('这个单词包暂时没有内容', 'ဤစကားလုံးအုပ်စုတွင် အကြောင်းအရာ မရှိသေးပါ'));
      let saved = 0;
      try { saved = Number(localStorage.getItem(progressKey(node.id)) || 0); }
      catch (_) { /* Browsers may deny localStorage; cards must still open. */ }
      setCategory(node);
      rememberLearningActivity({ kind: 'words', packID: node.id });
      setWords(safe);
      if (typeof window !== 'undefined') void prewarmHanziStroke(safe[0]?.hanzi || '');
      setKnowledge(readKnowledge(node.id));
      setReviewSequence(readReviewSequence(node.id));
      const targetIndex = initialWordID && node.id === initialPackID ? safe.findIndex(w=>String(w.id)===initialWordID) : -1;
      const start = targetIndex>=0 ? targetIndex : Number.isInteger(saved) ? Math.max(0, Math.min(safe.length-1, saved)) : 0;
      setIndex(start);
      try { localStorage.setItem(progressKey(node.id),String(start)); } catch (_) { /* optional storage */ }
      if (!fromBrowserRoute && browserRouterIsActive() && !favoritesOnly) {
        // Mark an intentional pack tap before notifying the route listener:
        // otherwise the listener may treat it as Back/Forward and reload.
        appliedBrowserPackRef.current = node.id;
        navigateBrowserRoute(wordPackPath(node.id));
      }
    } catch (err: any) {
      if (packRequestRef.current === requestID) {
        setError(err?.message || L('单词包加载失败', 'စကားလုံးအုပ်စု ဖွင့်မရပါ'));
      }
    } finally {
      if (packRequestRef.current === requestID) setLoading(false);
    }
  };

  // Word packs need their own browser history entry. Native Back/Forward
  // returns to the word library, while refreshing /learn/words/pack/:id opens
  // the same pack after the public catalog has been loaded.
  useEffect(() => {
    const routed = browserRouterIsActive();
    if (favoritesOnly || (!routed && !initialPackID) || loading) return;
    const desired = (routed ? routePackID : initialPackID) || '';
    if (appliedBrowserPackRef.current === desired) return;
    appliedBrowserPackRef.current = desired;
    if (!desired) {
      packRequestRef.current += 1;
      stopAllWordAudio();
      setCategory(null);
      setWords([]);
      setIndex(0);
      stopCardTransition();
      setStrokeOpen(false);
      setPronunciationOpen(false);
      setKnowledge({});
      setReviewSequence(0);
      setError('');
      return;
    }
    // Preserve older bookmarked links when HSK4 was a single 1000-word pack.
    const node = categories.find((item) => item.id === (desired === 'hsk4_3_0' ? 'hsk4_upper_3_0' : desired));
    if (!node) {
      setError(L('找不到这个单词包', 'ဤစကားလုံးအုပ်စု မတွေ့ပါ'));
      if (browserRouterIsActive()) navigateBrowserRoute('/learn/words', { replace: true });
      return;
    }
    if (category?.id !== node.id) void openCategory(node, true);
  }, [favoritesOnly, routePackID, initialPackID, categories, loading]);

  const word = (words[index] || null) as FavoriteBackedWord | null;
  const sourcePackId = word?.__favorite_pack_id || category?.id || '';
  const sourcePackTitle = word?.__favorite_pack_title || category?.title || L('单词', 'စကားလုံး');
  const knowledgeWordKey = (candidate: FavoriteBackedWord | LearningWord): string => favoritesOnly
    ? favoriteWordKey((candidate as FavoriteBackedWord).__favorite_pack_id || category?.id || '', candidate)
    : String(candidate.id);

  useEffect(() => {
    if (!word || !sourcePackId) {
      setFavorite(false);
      return;
    }
    setFavorite(isWordFavorite(sourcePackId, word));
  }, [word?.id, word?.hanzi, sourcePackId]);

  useEffect(() => {
    if (!autoReadEnabled || !word || !category || loading) return undefined;
    const currentWord = word;
    const timer = window.setTimeout(() => {
      stopAllWordAudio();
      void playWordChinese(currentWord, playbackRate, true);
    }, 180);
    return () => {
      window.clearTimeout(timer);
      stopAllWordAudio();
    };
  }, [word?.id, word?.hanzi, word?.level, sourcePackId, index, loading, autoReadEnabled, playbackRate]);

  useEffect(() => {
    let cancelled = false;
    const currentExamples = (word?.examples || []).filter((item) => item?.hanzi).slice(0, 2);
    const missingTexts = [
      ...(word?.hanzi && !word.pinyin && !generatedPinyin[word.hanzi] ? [word.hanzi] : []),
      ...currentExamples.filter((item) => !item.pinyin && item.hanzi && !generatedPinyin[item.hanzi]).map((item) => String(item.hanzi)),
    ];
    if (missingTexts.length === 0) return;

    void Promise.all(Array.from(new Set(missingTexts)).map(async (key) => {
      const value = await generateChinesePinyin(key);
      return [key, value] as const;
    })).then((entries) => {
      if (cancelled) return;
      setGeneratedPinyin((current) => {
        const next = { ...current };
        entries.forEach(([key, value]) => { if (value) next[key] = value; });
        return next;
      });
    });

    return () => { cancelled = true; };
  }, [word?.id, word?.hanzi, word?.pinyin, word?.examples]);




  // Per-word scroll offset is separate from the existing, per-pack word-index progress.
  // Storing on the word itself avoids losing the user's reading position during navigation.
  const wordScrollKey = (packID: string, candidate: LearningWord) =>
    'talkami_tg_word_scroll_v7_' + encodeURIComponent(packID) + '_' + encodeURIComponent(String(candidate.id));

  const saveWordScroll = () => {
    if (!word || !sourcePackId || !wordScrollRef.current || restoringScrollRef.current) return;
    try {
      localStorage.setItem(wordScrollKey(sourcePackId, word), String(Math.round(wordScrollRef.current.scrollTop)));
    } catch (_) { /* Private mode: keep working without persistence. */ }
  };

  useLayoutEffect(() => {
    if (!word || !sourcePackId || loading) return undefined;
    const node = wordScrollRef.current;
    if (!node) return undefined;
    restoringScrollRef.current = true;
    let saved = 0;
    try { saved = Number(localStorage.getItem(wordScrollKey(sourcePackId, word)) || 0); }
    catch (_) { /* Storage is optional. */ }
    node.scrollTop = Number.isFinite(saved) && saved > 0 ? saved : 0;
    const frame = window.requestAnimationFrame(() => {
      // Restore after the word content has laid out (important for Burmese wrapping).
      node.scrollTop = Number.isFinite(saved) && saved > 0 ? saved : 0;
      restoringScrollRef.current = false;
    });
    return () => { window.cancelAnimationFrame(frame); restoringScrollRef.current = false; };
  }, [sourcePackId, word?.id, index, loading]);

  const commitIndex = (value: number) => {
    if (!category) return;
    setIndex(value);
    rememberLearningActivity({ kind: 'words', packID: category.id });
    try { localStorage.setItem(progressKey(category.id), String(value)); } catch (_) { /* noop */ }
  };

  // Swipe the ENTIRE reading sheet (including controls) away before changing
  // the word. The contrasting stage background becomes visible between cards.
  const moveCard = (next: number, direction: 'up' | 'down') => {
    if (!category || words.length === 0 || strokeOpen || pronunciationOpen || cardMotion !== 'idle'
        || motionTimer.current !== null || enterTimer.current !== null) return;
    const value = Math.max(0, Math.min(words.length - 1, next));
    if (value === index) return;
    saveWordScroll();
    stopAllWordAudio();
    if (reviewAdvanceTimer.current != null) {
      window.clearTimeout(reviewAdvanceTimer.current);
      reviewAdvanceTimer.current = null;
    }
    // Respect reduced-motion settings without disabling normal swipe clarity.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      commitIndex(value);
      return;
    }
    setCardMotion(direction === 'up' ? 'leave-up' : 'leave-down');
    motionTimer.current = window.setTimeout(() => {
      motionTimer.current = null;
      commitIndex(value);
      setCardMotion(direction === 'up' ? 'enter-from-bottom' : 'enter-from-top');
      enterTimer.current = window.setTimeout(() => {
        enterTimer.current = null;
        setCardMotion('idle');
      }, 290);
    }, 240);
  };

  const handleAutoReadToggle = () => {
    const next = !autoReadEnabled;
    setAutoReadEnabled(next);
    if (!next) stopAllWordAudio();
    try { localStorage.setItem(WORD_AUTO_READ_KEY, next ? '1' : '0'); } catch (_) { /* storage disabled */ }
  };

  // Trackpad/mouse-wheel navigation is intentionally throttled: one physical
  // scroll gesture should change one word, not accidentally skip several.
  const switchByDesktopWheel = (event: React.WheelEvent<HTMLElement>) => {
    if (!window.matchMedia?.('(min-width: 768px) and (pointer: fine)').matches
        || settingsOpen || strokeOpen || pronunciationOpen || !category
        || cardMotion !== 'idle') return;
    // Scroll long word definitions before switching words by mouse wheel.
    const backScroll = event.target instanceof Element
      ? event.target.closest<HTMLElement>('.tg-word-back-content') : null;
    if (backScroll && backScroll.scrollHeight > backScroll.clientHeight + 6) {
      const canScroll = event.deltaY > 0
        ? backScroll.scrollTop + backScroll.clientHeight < backScroll.scrollHeight - 5
        : backScroll.scrollTop > 5;
      if (canScroll) return;
    }
    // At reduced browser height the portrait sheet is intentionally taller
    // than the stage. Let the native stage scrollbar move before flipping.
    const stage = event.currentTarget;
    if (stage.scrollHeight > stage.clientHeight + 6) {
      const canScrollStage = event.deltaY > 0
        ? stage.scrollTop + stage.clientHeight < stage.scrollHeight - 5
        : stage.scrollTop > 5;
      if (canScrollStage) {
        desktopWheelRef.current.distance = 0;
        return;
      }
    }
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.2) return;
    const wheel = desktopWheelRef.current;
    const now = Date.now();
    if (now - wheel.lastAt > 320) wheel.distance = 0;
    wheel.lastAt = now;
    wheel.distance += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
    if (Math.abs(wheel.distance) < 65 || now - wheel.switchedAt < 550) return;
    const direction = wheel.distance > 0 ? 1 : -1;
    wheel.distance = 0;
    wheel.switchedAt = now;
    moveCard(index + direction, direction > 0 ? 'up' : 'down');
  };

  const back = () => {
    stopAllWordAudio();
    if (reviewAdvanceTimer.current != null) {
      window.clearTimeout(reviewAdvanceTimer.current);
      reviewAdvanceTimer.current = null;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return;
    }
    if (pronunciationOpen) {
      setPronunciationOpen(false);
      return;
    }
    if (strokeOpen) {
      setStrokeOpen(false);
      return;
    }
    if (category) {
      saveWordScroll();
      if (initialPackID || favoritesOnly) { onBack(); return; }
      if (browserRouterIsActive() && !favoritesOnly) {
        backBrowserRoute('/learn/words');
        return;
      }
      packRequestRef.current += 1;
      setCategory(null);
      setWords([]);
      setIndex(0);
      setKnowledge({});
      setReviewSequence(0);
      stopCardTransition();
      setError('');
      setToast('');
      return;
    }
    onBack();
  };

  // Route system Back through pronunciation -> stroke -> pack -> catalog.
  internalBackRef.current = () => {
    if (!settingsOpen && !pronunciationOpen && !strokeOpen && !category) return false;
    back();
    return true;
  };
  useEffect(() => {
    if (!registerBackHandler) return undefined;
    const handler = () => internalBackRef.current();
    registerBackHandler(handler);
    return () => registerBackHandler(null);
  }, [registerBackHandler]);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [settingsOpen]);

  const playSpellingURL = (url: string, runID: number): Promise<boolean> =>
    runID === spellingRun.current ? playRecordedSpellingClip(url,playbackRate) : Promise.resolve(false);

  const playPinyinSpelling = async (
    currentWord: LearningWord,
    options: { quiet?: boolean } = {},
  ) => {
    stopAllWordAudio();
    unlockRecordedWordAudio();
    unlockLearningAudio();
    const runID = spellingRun.current;
    setSpelling(true);

    try {
      const sequence = await resolvePinyinSpellingAudio(currentWord.pinyin || currentWord.tts_pinyin || generatedPinyin[currentWord.hanzi] || '');
      if (runID !== spellingRun.current) return;
      if (sequence.length === 0) {
        setSpelling(false);
        if (!options.quiet) showToast(L('这个单词暂时没有可用拼读音频', 'ဤစကားလုံးအတွက် စာလုံးပေါင်းအသံ မရှိသေးပါ'));
        return;
      }

      let playedCount = 0;
      for (const item of sequence) {
        if (runID !== spellingRun.current) return;
        // The syllable library only records tones 1–4. Do not invent a
        // tone-1 reading for neutral tone or pass literal SSML to LibreTTS:
        // listen to neutral syllables in the contextual whole-word reading.
        if (item.tone === 5 || !item.url) continue;
        if (await playSpellingURL(item.url, runID)) playedCount += 1;
      }

      if (runID !== spellingRun.current) return;
      // Always finish with the whole word; it teaches the real light tone,
      // and is still usable when syllable audio is temporarily unavailable.
      const wholeWordPlayed = await playWordChinese(currentWord, playbackRate);
      if (runID !== spellingRun.current) return;
      if (playedCount === 0 && !wholeWordPlayed && !options.quiet) {
        showToast(L('拼读音频暂时无法播放', 'စာလုံးပေါင်းအသံကို ယာယီဖွင့်မရပါ'));
      }
    } catch (_) {
      if (runID === spellingRun.current && !options.quiet) {
        showToast(L('拼读音频暂时无法播放', 'စာလုံးပေါင်းအသံကို ယာယီဖွင့်မရပါ'));
      }
    } finally {
      if (runID === spellingRun.current) setSpelling(false);
    }
  };

  const saveKnowledge = (currentWord: LearningWord, value: KnowledgeAnswer) => {
    if (!category || cardMotion !== 'idle' || strokeOpen || pronunciationOpen) return;

    const wordID = String(currentWord.id);
    const wordKey = knowledgeWordKey(currentWord);
    const sourceID = favoritesOnly
      ? (currentWord as FavoriteBackedWord).__favorite_pack_id || category.id
      : category.id;
    const previous = knowledge[wordKey];
    const sequence = reviewSequence + 1;
    const sourceSequence = favoritesOnly ? readReviewSequence(sourceID) + 1 : sequence;
    const now = Date.now();

    let record: KnowledgeRecord;
    if (value === 'learning') {
      const misses = (previous?.misses || 0) + 1;
      // Repeat weak words later in the same session, but not immediately.
      // Cycle 5 -> 6 -> 7 -> 8 cards as misses accumulate.
      const shortGap = 5 + ((misses - 1) % 4);
      record = {
        state: 'learning',
        knownStreak: 0,
        misses,
        nextReviewAt: 0,
        nextReviewStep: sequence + shortGap,
      };
    } else {
      const knownStreak = (previous?.knownStreak || 0) + 1;
      const intervalIndex = Math.min(knownStreak - 1, REVIEW_INTERVAL_DAYS.length - 1);
      const intervalDays = REVIEW_INTERVAL_DAYS[intervalIndex];

      record = {
        state: knownStreak >= 4 ? 'mastered' : 'known',
        knownStreak,
        misses: previous?.misses || 0,
        nextReviewAt: now + intervalDays * DAY_MS,
        nextReviewStep: Number.MAX_SAFE_INTEGER,
      };
    }

    const nextKnowledge: KnowledgeMap = { ...knowledge, [wordKey]: record };
    setKnowledge(nextKnowledge);
    setReviewSequence(sequence);

    try {
      if (favoritesOnly) {
        const sourceRecord = value === 'learning'
          ? { ...record, nextReviewStep: sourceSequence + (record.nextReviewStep - sequence) }
          : record;
        localStorage.setItem(knowledgeKey(sourceID), JSON.stringify({
          ...readKnowledge(sourceID),
          [wordID]: sourceRecord,
        }));
        localStorage.setItem(reviewSequenceKey(sourceID), String(sourceSequence));
      } else {
        localStorage.setItem(knowledgeKey(category.id), JSON.stringify(nextKnowledge));
      }
      localStorage.setItem(reviewSequenceKey(category.id), String(sequence));
    } catch (_) { /* noop */ }

    // 1) Weak words due for short-term repetition have the highest priority.
    let nextIndex = -1;
    let bestShortStep = Number.MAX_SAFE_INTEGER;
    let bestMisses = -1;
    words.forEach((candidate, candidateIndex) => {
      if (candidateIndex === index) return;
      const candidateRecord = nextKnowledge[knowledgeWordKey(candidate)];
      if (!candidateRecord || candidateRecord.state !== 'learning') return;
      if (candidateRecord.nextReviewStep > sequence) return;

      if (
        candidateRecord.nextReviewStep < bestShortStep
        || (candidateRecord.nextReviewStep === bestShortStep && candidateRecord.misses > bestMisses)
      ) {
        nextIndex = candidateIndex;
        bestShortStep = candidateRecord.nextReviewStep;
        bestMisses = candidateRecord.misses;
      }
    });

    // 2) Then surface time-based reviews that are actually due today.
    if (nextIndex < 0) {
      let earliestDueAt = Number.MAX_SAFE_INTEGER;
      words.forEach((candidate, candidateIndex) => {
        if (candidateIndex === index) return;
        const candidateRecord = nextKnowledge[knowledgeWordKey(candidate)];
        if (!candidateRecord || candidateRecord.state !== 'known') return;
        if (candidateRecord.nextReviewAt > now) return;
        if (candidateRecord.nextReviewAt < earliestDueAt) {
          earliestDueAt = candidateRecord.nextReviewAt;
          nextIndex = candidateIndex;
        }
      });
    }

    // 3) Otherwise continue forward to the next new/due word.
    if (nextIndex < 0) {
      for (let candidateIndex = index + 1; candidateIndex < words.length; candidateIndex += 1) {
        const candidateRecord = nextKnowledge[knowledgeWordKey(words[candidateIndex])];
        if (!candidateRecord) {
          nextIndex = candidateIndex;
          break;
        }
        if (candidateRecord.state === 'learning' && candidateRecord.nextReviewStep <= sequence) {
          nextIndex = candidateIndex;
          break;
        }
        if (candidateRecord.state === 'known' && candidateRecord.nextReviewAt <= now) {
          nextIndex = candidateIndex;
          break;
        }
      }
    }

    // A saved position can be at the end while earlier new cards are still unseen.
    if (nextIndex < 0) {
      for (let candidateIndex = 0; candidateIndex < index; candidateIndex += 1) {
        const candidateRecord = nextKnowledge[knowledgeWordKey(words[candidateIndex])];
        if (!candidateRecord
          || (candidateRecord.state === 'learning' && candidateRecord.nextReviewStep <= sequence)
          || (candidateRecord.state === 'known' && candidateRecord.nextReviewAt <= now)) {
          nextIndex = candidateIndex;
          break;
        }
      }
    }

    // Small decks cannot always reach the usual 5–8-card delay.
    // Keep their weak words in circulation rather than stranding them.
    if (nextIndex < 0) {
      let earliestPendingStep = Number.MAX_SAFE_INTEGER;
      words.forEach((candidate, candidateIndex) => {
        if (candidateIndex === index) return;
        const candidateRecord = nextKnowledge[knowledgeWordKey(candidate)];
        if (candidateRecord?.state !== 'learning') return;
        if (candidateRecord.nextReviewStep < earliestPendingStep) {
          earliestPendingStep = candidateRecord.nextReviewStep;
          nextIndex = candidateIndex;
        }
      });
    }

    if (record.state === 'mastered') {
      showToast(L('连续 4 次标记学会，已掌握', '၄ ကြိမ်ဆက်တိုက် တတ်ပြီးဟု မှတ်ထားသဖြင့် ကျွမ်းကျင်ပြီ'));
    }

    if (nextIndex >= 0) {
      if (reviewAdvanceTimer.current != null) window.clearTimeout(reviewAdvanceTimer.current);
      reviewAdvanceTimer.current = window.setTimeout(() => {
        reviewAdvanceTimer.current = null;
        moveCard(nextIndex, 'up');
      }, 90);
      return;
    }

    if (record.state !== 'mastered') {
      showToast(value === 'known'
        ? L('已记录，按间隔复习', 'မှတ်ထားပြီး၊ သတ်မှတ်အကွာအဝေးအတိုင်း ပြန်လေ့လာမည်')
        : L('已加入重点复习，本轮稍后再出现', 'အဓိက ပြန်လေ့လာရန် ထည့်ပြီး၊ ဒီအကြိမ်မှာ နောက်မှ ပြန်ပေါ်မည်'));
    }
  };

  const toggleFavorite = () => {
    if (!word || !sourcePackId) return;
    const next = !favorite;
    setFavorite(next);
    setWordFavorite(sourcePackId, sourcePackTitle, word, next);
    showToast(next ? L('已收藏', 'သိမ်းထားသည်') : L('已取消收藏', 'သိမ်းထားမှု ပယ်ဖျက်ပြီး'));

    if (!next && favoritesOnly) {
      window.setTimeout(() => {
        setWords((current) => {
          const nextWords = current.filter((item) => item !== word);
          setIndex((currentIndex) => Math.max(0, Math.min(currentIndex, nextWords.length - 1)));
          return nextWords;
        });
      }, 180);
    }
  };

  const readWordChinese = async (currentWord: LearningWord) => {
    stopAllWordAudio();
    unlockRecordedWordAudio();
    const runID=spellingRun.current;
    unlockLearningAudio();
    const played = await playWordChinese(currentWord, playbackRate);
    if(runID!==spellingRun.current)return;
    if (!played) showToast(L('暂时无法朗读，请检查网络或设备语音', 'အသံဖွင့်၍ မရသေးပါ။ အင်တာနက် သို့မဟုတ် စက်ရဲ့အသံကို စစ်ဆေးပါ'));
  };

  const readExampleChinese = async (
    example: { id?: string; hanzi?: string; burmese?: string },
    exampleIndex: number,
  ) => {
    stopAllWordAudio();
    unlockRecordedWordAudio();
    unlockLearningAudio();
    const runID=spellingRun.current;
    setActiveExampleIndex(exampleIndex);
    try {
      const played = await playRecordingThenSpeech(
        () => word && example.id ? playRecordedWordAudio(word, playbackRate, 'example', example.id) : Promise.resolve(false),
        () => speakChineseDevice(String(example.hanzi || ''), playbackRate),
        () => runID === spellingRun.current,
      );
      if (runID === spellingRun.current && !played) showToast(L('暂时无法朗读，请检查网络或设备语音', 'အသံဖွင့်၍ မရသေးပါ။ အင်တာနက် သို့မဟုတ် စက်ရဲ့အသံကို စစ်ဆေးပါ'));
    } finally {
      if (runID === spellingRun.current) setActiveExampleIndex(null);
    }
  };

  const readCollocationChinese = async (
    text: string,
    _myText: string | undefined,
    collocationIndex: number,
  ) => {
    stopAllWordAudio();
    unlockRecordedWordAudio();
    unlockLearningAudio();
    const runID=spellingRun.current;
    setActiveCollocationIndex(collocationIndex);
    try {
      const clipID = word?.collocation_ids?.[text];
      const played = await playRecordingThenSpeech(
        () => word && clipID ? playRecordedWordAudio(word, playbackRate, 'collocation', clipID) : Promise.resolve(false),
        () => speakChineseDevice(text, playbackRate),
        () => runID === spellingRun.current,
      );
      if (runID === spellingRun.current && !played) showToast(L('暂时无法朗读，请检查网络或设备语音', 'အသံဖွင့်၍ မရသေးပါ။ အင်တာနက် သို့မဟုတ် စက်ရဲ့အသံကို စစ်ဆေးပါ'));
    } finally {
      if (runID === spellingRun.current) setActiveCollocationIndex(null);
    }
  };

  const shareWord = async (currentWord: LearningWord) => {
    const text = buildShareText(currentWord, uiLanguage);
    const miniAppURL = getMiniAppShareURL();
    const copyText = miniAppURL
      ? `${text}\n\n${L('打开 Talkami', 'Talkami ကိုဖွင့်ရန်')}：${miniAppURL}`
      : text;

    try {
      const telegramWebApp = (window as any)?.Telegram?.WebApp;
      if (telegramWebApp?.openTelegramLink && miniAppURL) {
        const shareURL = `https://t.me/share/url?url=${encodeURIComponent(miniAppURL)}&text=${encodeURIComponent(text)}`;
        telegramWebApp.openTelegramLink(shareURL);
        return;
      }

      if (navigator.share) {
        await navigator.share({
          title: `${currentWord.hanzi}${currentWord.pinyin ? ` · ${currentWord.pinyin}` : ''} | Talkami`,
          text,
          ...(miniAppURL ? { url: miniAppURL } : {}),
        });
        if (!miniAppURL) showToast(L('已分享学习内容；未附加错误网页链接', 'လေ့လာမှုအကြောင်းအရာကို မျှဝေပြီးပါပြီ။ မှားယွင်းသော ဝဘ်လင့် မထည့်ထားပါ'));
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyText);
        showToast(miniAppURL ? L('已复制分享内容', 'မျှဝေမည့်အကြောင်းအရာ ကူးပြီး') : L('已复制内容；小程序链接未配置', 'အကြောင်းအရာ ကူးပြီး။ Mini App လင့် မသတ်မှတ်ရသေးပါ'));
        return;
      }
      if (legacyCopy(copyText)) {
        showToast(miniAppURL ? L('已复制分享内容', 'မျှဝေမည့်အကြောင်းအရာ ကူးပြီး') : L('已复制内容；小程序链接未配置', 'အကြောင်းအရာ ကူးပြီး။ Mini App လင့် မသတ်မှတ်ရသေးပါ'));
        return;
      }
      showToast(L('暂时无法分享', 'ယာယီ မျှဝေမရပါ'));
    } catch (err: any) {
      if (err?.name !== 'AbortError') showToast(L('暂时无法分享', 'ယာယီ မျှဝေမရပါ'));
    }
  };

  if (favoritesOnly && !loading && words.length === 0) {
    return (
      <main className="tg-learning-library">
        <LearningTopBar title={L('单词收藏', 'သိမ်းထားသော စကားလုံးများ')} onBack={onBack} />
        <div className="tg-learning-state">{L('还没有收藏单词。学习单词时点右上角 ♥，以后会出现在这里。', 'စကားလုံး မသိမ်းရသေးပါ။ လေ့လာနေစဉ် အပေါ်ညာဘက် ♥ ကိုနှိပ်ပါ။')}</div>
      </main>
    );
  }

  const importDesktopJSON = async (file: File) => {
    if (desktopImportBusy) return;
    setDesktopImportBusy(true);
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('JSON 文件不能超过 15MB');
      const pack = parseDesktopWordJSON(await file.text(), file.name);
      await saveDesktopImportedWordPack(pack);
      const updated = await loadDesktopImportedWordPacks();
      setImportedPacks(updated);
      setCategories(current => [...updated.map(item => item.node),
        ...current.filter(node => !String(node.id).startsWith('local:'))]);
      setDesktopAudioPackID(String(pack.node.id));
      showToast(L('导入成功：', 'ထည့်သွင်းပြီးပါပြီ။ ') + pack.words.length + L(' 个单词，ID 保持不变', ' လုံး။ ID မပြောင်းပါ'));
    } catch (reason: any) {
      showToast(String(reason?.message || L('导入失败', 'ထည့်သွင်းမအောင်မြင်ပါ')));
    } finally { setDesktopImportBusy(false); }
  };

  const importDesktopMP3 = async (file: File) => {
    const targetPackID = desktopAudioPackID || String(importedPacks[0]?.node.id || '');
    const pack = importedPacks.find(item => String(item.node.id) === targetPackID);
    if (!pack || desktopImportBusy) return;
    setDesktopImportBusy(true);
    try {
      const count = await importDesktopWordAudioZip(file, pack);
      showToast(L('已按原始 ID 导入 ', 'ID အတိုင်း အသံထည့်ပြီး ') + count + ' MP3');
    } catch (reason: any) {
      showToast(String(reason?.message || L('音频导入失败', 'အသံထည့်မရပါ')));
    } finally { setDesktopImportBusy(false); }
  };

  const openPortraitLiveWindow = () => {
    // A direct user click opens a real 9:16 browser window for Douyin/OBS
    // window capture. Preserve the current word pack and local reading progress.
    const url = new URL(window.location.href);
    if (category && category.id !== '__favorites__') url.pathname = wordPackPath(String(category.id));
    url.searchParams.set('talkami_word_live', '1');
    const popup = window.open(url.toString(), 'talkami-word-live-portrait',
      'popup=yes,width=470,height=875,left=120,top=40,resizable=yes,scrollbars=yes');
    if (popup) popup.focus();
    else showToast(L('请允许浏览器弹出9:16直播窗口', '9:16 Live window ဖွင့်ရန် popup ခွင့်ပြုပါ'));
  };

  const downloadChosenPack = async () => {
    const node = downloadPack;
    if (!node || downloadBusy) return;
    const controller = new AbortController();
    downloadController.current = controller;
    setDownloadBusy(true);
    setDownloadPaused(false);
    setDownloadError('');
    setDownloadProgress(null);
    try {
      await installR2WordPack(String(node.id), setDownloadProgress, controller.signal);
      if (controller.signal.aborted) return;
      setDownloadPack(null);
      setDownloadProgress(null);
      if(onSelectPack)onSelectPack(String(node.id));else await openCategory(node);
    } catch (reason: any) {
      if (!controller.signal.aborted) setDownloadError(uiLanguage === 'zh'
        ? (reason?.message || '课程下载失败，请检查网络后重试')
        : 'ဒေါင်းလုပ် မအောင်မြင်ပါ။ အင်တာနက်၊ ဖုန်းသိုလှောင်မှုနဲ့ R2 ဖိုင်ကို စစ်ဆေးပြီး ထပ်ကြိုးစားပါ။');
    } finally {
      if (downloadController.current === controller) {
        downloadController.current = null;
        setDownloadBusy(false);
      }
    }
  };

  const closeDownloadDialog = () => {
    // Leaving the dialog must also stop an in-flight download; completed
    // chunks remain available for the next attempt.
    downloadController.current?.abort();
    downloadController.current = null;
    setDownloadPack(null);
    setDownloadBusy(false);
    setDownloadError('');
    setDownloadProgress(null);
    setDownloadPaused(false);
  };

  const pauseChosenDownload = () => {
    downloadController.current?.abort();
    setDownloadPaused(true);
    setDownloadBusy(false);
  };

  // Keep user imports, HSK decks and the 16 practical scenes visually distinct.
  // Every practical category is loaded only on tap (not a 5939-word bulk fetch).
  const catalogGroups = [
    {
      key: 'custom', title: L('我的单词包', 'ကိုယ်တိုင်ထည့်ထားသော စကားလုံးများ'),
      nodes: categories.filter(node => String(node.id).startsWith('local:')),
    },
    {
      key: 'hsk', title: L('HSK 3.0 · 2025 版', 'HSK 3.0 · ၂၀၂၅'),
      nodes: categories.filter(node => /^hsk[1-4]_3_0$/.test(String(node.id))
        || /^hsk4_(upper|lower)_3_0$/.test(String(node.id))),
    },
    {
      key: 'practical', title: L('实用分类词汇 · 16 大类', 'အသုံးဝင်သော စကားလုံး · အုပ်စု ၁၆ ခု'),
      nodes: categories.filter(node => /^practical_v5_(0[1-9]|1[0-6])$/.test(String(node.id))),
    },
    {
      key: 'others', title: L('其他词库', 'အခြား စကားလုံးများ'),
      nodes: categories.filter(node => !String(node.id).startsWith('local:')
        && !/^hsk[1-4]_3_0$/.test(String(node.id))
        && !/^hsk4_(upper|lower)_3_0$/.test(String(node.id))
        && !/^practical_v5_(0[1-9]|1[0-6])$/.test(String(node.id))),
    },
  ].filter(group => group.nodes.length > 0);

  if (!category) {
    return (
      <main className="tg-learning-library tg-word-library-v5 tg-word-library-v9">
        {catalogHeader}
        {downloadPack && (
          <section role="dialog" aria-modal="true" aria-label={L('下载学习资源', 'သင်ခန်းစာဖိုင် ဒေါင်းလုပ်')}
            className="tg-r2-download-backdrop"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) closeDownloadDialog();
            }}>
            <div className="tg-r2-download-dialog">
              <h2>{catalogTitle(downloadPack)}</h2>
              <p className="tg-r2-download-description">
                {L('可选择下载离线录音，完成后自动安装。无需下载也可以在线学习。',
                  'သင်ခန်းစာဖိုင်ကို အရင်ဒေါင်းလုပ်လုပ်ပါ။ ပြီးသွားရင် အလိုအလျောက် သိမ်းဆည်းပေးမယ်။ နောက်တစ်ခါ ဖုန်းထဲက အသံဖိုင်ကို တိုက်ရိုက် အသုံးပြုနိုင်ပါတယ်။')}
              </p>
              <div className="tg-r2-download-progress" role="status" aria-live="polite">
                <strong>
                  {downloadPaused ? L('已暂停，可以继续下载', 'ခဏရပ်ထားပါတယ်။ ပြန်ဆက်ဒေါင်းလုပ်လုပ်နိုင်ပါတယ်။')
                    : downloadProgress
                    ? (downloadProgress.phase === 'download' ? L('正在下载', 'ဒေါင်းလုပ်ဆွဲနေသည်')
                      : downloadProgress.phase === 'verify' ? L('检查文件', 'ဖိုင်စစ်ဆေးနေသည်')
                      : downloadProgress.phase === 'unzip' ? L('正在解压', 'ဖိုင်ဖြည်နေသည်')
                      : L('正在保存录音', 'အသံဖိုင် သိမ်းနေသည်'))
                    : L('等待开始下载', 'ဒေါင်းလုပ်စရန် အသင့်ဖြစ်နေပါပြီ')}
                </strong>
                {downloadProgress && <>
                  <span>{L('资源包', 'ဖိုင်အပိုင်း')} {downloadProgress.part}/{downloadProgress.partCount} · {Math.min(100,
                    Math.round(downloadProgress.completed / Math.max(1, downloadProgress.total) * 100))}%</span>
                  <div className="tg-r2-download-track" role="progressbar"
                    aria-label={L('安装进度', 'ထည့်သွင်းမှု တိုးတက်မှု')}
                    aria-valuemin={0} aria-valuemax={100}
                    aria-valuenow={Math.min(100, Math.round(downloadProgress.completed / Math.max(1, downloadProgress.total) * 100))}>
                    <div style={{ width: Math.min(100, Math.round(downloadProgress.completed / Math.max(1, downloadProgress.total) * 100)) + '%' }} />
                  </div>
                  {downloadProgress.phase === 'download' && <small>
                    {(downloadProgress.completed / 1048576).toFixed(1)} / {(downloadProgress.total / 1048576).toFixed(1)} MB
                    {downloadProgress.speedBytesPerSecond ? ' · ' + (downloadProgress.speedBytesPerSecond / 1048576).toFixed(1) + ' MB/s' : ''}
                    {downloadProgress.resumedBytes ? ' · ' + L('已恢复部分数据', 'ယခင်ဒေါင်းလုပ်ကို ဆက်လုပ်နေသည်') : ''}
                  </small>}
                </>}
              </div>
              {downloadError && <p role="alert" className="tg-r2-download-error">{downloadError}</p>}
              <div className="tg-r2-download-actions">
                <button type="button" className="tg-r2-download-primary"
                  onClick={() => { void downloadChosenPack(); }} disabled={downloadBusy}>
                  {downloadBusy ? L('正在处理…', 'လုပ်ဆောင်နေသည်…')
                    : downloadPaused || downloadProgress || downloadError ? L('继续下载', 'ဆက်ဒေါင်းလုပ်လုပ်မယ်')
                      : L('下载并安装', 'ဒေါင်းလုပ်လုပ်ပြီး ထည့်သွင်းမယ်')}
                </button>
                {downloadBusy && <button type="button" className="tg-r2-download-secondary"
                  onClick={pauseChosenDownload}>{L('暂停下载', 'ခဏရပ်မယ်')}</button>}
                {!downloadBusy && <button type="button" className="tg-r2-download-secondary" onClick={() => { const selected = downloadPack; closeDownloadDialog(); if (selected) {if(onSelectPack)onSelectPack(String(selected.id));else void openCategory(selected, true, true);} }}>{L('直接学习（在线播放）', 'စာသားကို အရင်လေ့လာမယ်')}</button>}
                <button type="button" className="tg-r2-download-secondary"
                  onClick={() => { closeDownloadDialog(); if (initialPackID) onBack(); }}>{L('返回分类', 'အမျိုးအစားများသို့ ပြန်မယ်')}</button>
              </div>
              <p className="tg-r2-download-footnote">
                {L('网络中断后可以继续；已完成的 HSK4 分包不会重新下载。',
                  'အင်တာနက်ပြတ်သွားရင် ပြန်ဆက်လို့ရပါတယ်။ HSK4 ရဲ့ ပြီးသွားတဲ့ ဖိုင်အပိုင်းကို ပြန်ဒေါင်းစရာ မလိုပါ။')}
              </p>
            </div>
          </section>
        )}
        {loading && <div className="tg-learning-state tg-learning-loading-plain">{L('正在读取单词数据…', 'စကားလုံးဒေတာ ဖွင့်နေသည်…')}</div>}
        {error && <div className="tg-learning-state tg-learning-state-error">{error}</div>}
        <div className="tg-word-desktop-import-panel">
          <input type="file" ref={desktopImportJSONFile} accept=".json,application/json" className="tg-word-desktop-import-file"
            aria-label={L('选择单词 JSON 文件', 'JSON စကားလုံးဖိုင် ရွေးပါ')}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importDesktopJSON(file);
            }} />
          <input type="file" ref={desktopImportAudioFile} accept=".zip,application/zip" className="tg-word-desktop-import-file"
            aria-label={L('选择配音 ZIP 文件', 'ZIP အသံဖိုင် ရွေးပါ')}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importDesktopMP3(file);
            }} />
          <button type="button" disabled={desktopImportBusy}
            onClick={() => desktopImportJSONFile.current?.click()}>
            {L('导入单词 JSON', 'JSON စကားလုံးတင်ရန်')}
          </button>
          {importedPacks.length > 0 && <>
            <select aria-label={L('选择音频对应词库', 'အသံဖိုင်နှင့် ကိုက်ညီသော စာရင်းရွေးပါ')}
              value={desktopAudioPackID || String(importedPacks[0].node.id)}
              onChange={event => setDesktopAudioPackID(event.target.value)}>
              {importedPacks.map(pack => <option key={pack.node.id} value={pack.node.id}>{pack.node.title}</option>)}
            </select>
            <button type="button" disabled={desktopImportBusy}
              onClick={() => desktopImportAudioFile.current?.click()}>
              {L('导入配音 ZIP', 'MP3 ZIP တင်ရန်')}
            </button>
          </>}
          <small>{L('ID 原样保留；音频名须为 1000655.mp3、1000655_ex01.mp3 等。仅保存在此电脑。',
            'ID မပြောင်းပါ။ အသံဖိုင်အမည်သည် မူရင်း ID.mp3 ဖြစ်ရမည်။')}</small>
        </div>
        {resumeDeck && <button className="deck-resume" type="button"
          onClick={()=>onSelectPack ? onSelectPack(resumeDeck.id) : void openCategory(resumeDeck)}>
          <span>{L('继续学习','ဆက်လေ့လာရန်')} · {deckPosition(resumeDeck) || 1} / {resumeDeck.item_count}</span>
          <strong>{catalogTitle(resumeDeck)}</strong><b aria-hidden="true">›</b>
        </button>}
        <section className="deck-grid">
          {catalogGroups.map(group => (
            <React.Fragment key={group.key}>
              <h2>{group.title}</h2>
              {group.nodes.map(node => {
                const id = String(node.id);
                const {tone, mark} = deckSymbol(id);
                const pos = deckPosition(node);
                const count = node.item_count || 0;
                const title = catalogTitle(node).replace(/^\d{2}\s*[·、.]\s*/, '');
                const sub = pos ? L('第 '+pos+' / '+count+' 词',pos+' / '+count+' လုံး') : count + L(' 词',' လုံး');
                return <div key={id} className={'deck-tile tone-'+tone}>
                  <button type="button" className="tg-word-category-cover-card deck-open"
                    onClick={()=>onSelectPack ? onSelectPack(id) : void openCategory(node)}>
                    <span className={'deck-symbol'+(id.startsWith('hsk')?' book':'')} aria-hidden="true">{mark}</span>
                    <strong>{title}</strong>
                    {count>0 && <small>{sub}</small>}
                    {count>0 && <span className="deck-track" aria-hidden="true"><i style={{width:(100*pos/count)+'%'}}/></span>}
                  </button>
                  {r2WordPackRequiresDownload(id) && <button type="button" className="standalone-offline-download"
                    onClick={()=>{setDownloadPack(node);setDownloadProgress(null);setDownloadError('')}}
                    title={L('下载离线录音','အသံဖိုင် ဒေါင်းလုပ်လုပ်ရန်')}
                    aria-label={L('下载离线录音','အသံဖိုင် ဒေါင်းလုပ်လုပ်ရန်')+' · '+title}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
                  </button>}
                </div>;
              })}
            </React.Fragment>
          ))}
        </section>
        {toast && <div className="tg-word-share-toast" role="status">{toast}</div>}
      </main>
    );
  }

  const progress = words.length > 0 ? ((index + 1) / words.length) * 100 : 0;
  const currentKnowledge = word ? knowledge[knowledgeWordKey(word)] : undefined;
  const currentKnowledgeState = currentKnowledge?.state;
  const examples = (word?.examples || []).filter((item) => item?.hanzi).slice(0, 2);
  const collocations = (word?.collocations || []).filter(Boolean).slice(0, 6);
  const collocationsMy = (word?.collocations_my || []).slice(0, collocations.length);
  const collocationsPinyin = (word?.collocations_pinyin || []).slice(0, collocations.length);
  // Burmese belongs immediately below the Chinese word, above the divider.
  // Older packs sometimes place a Burmese-only gloss in "definition".
  const rawDefinition = String(word?.definition || '').trim();
  const englishDefinition = String(word?.english || '').trim();
  const definitionIsBurmese = /[\u1000-\u109F\uAA60-\uAA7F]/.test(rawDefinition);
  const burmeseTranslation = String(word?.burmese || '').trim() || (definitionIsBurmese ? rawDefinition : '');
  const otherDefinition = (definitionIsBurmese ? englishDefinition : (rawDefinition || englishDefinition)).trim();
  const secondaryDefinition = otherDefinition && otherDefinition !== burmeseTranslation ? otherDefinition : '';
  const wordPinyin = word?.pinyin || generatedPinyin[word?.hanzi || ''] || '';
  const breakdown = (word?.breakdown || []).filter((item) => item?.text).slice(0, 4);

  // Practical vocabulary uses the short-phrase-style scrollable reader, not the HSK flashcard.
  // Examples and collocations are intentionally absent from this view.
  if (category && /^practical_v5_(0[1-9]|1[0-6])$/.test(String(category.id))) {
    const query = practicalSearch.trim().toLocaleLowerCase();
    const visible = query ? words.filter(item => [item.hanzi, item.pinyin, item.burmese, item.phonetic_my, item.subcategory].some(value => String(value || '').toLocaleLowerCase().includes(query))) : words;
    return (
      <main className="tg-learning-library tg-practical-phrase-reader" style={{maxWidth:860,margin:'0 auto',padding:'16px 16px 80px',minHeight:'100dvh'}}>
        <header style={{display:'flex',alignItems:'center',gap:12,marginBottom:16}}>
          <button type="button" onClick={back} aria-label={L('返回','နောက်သို့')}>‹</button>
          <div style={{flex:1,minWidth:0}}><strong>{catalogTitle(category)}</strong><div style={{fontSize:12,opacity:.65}}>{words.length} {L('个单词','စကားလုံး')}</div></div>
          <button type="button" onClick={()=>setPracticalShowPhonetic(v=>!v)} aria-pressed={practicalShowPhonetic}>{L('谐音','အသံထွက်')} {practicalShowPhonetic?'✓':'–'}</button>
        </header>
        <input type="search" value={practicalSearch} onChange={event=>setPracticalSearch(event.target.value)} placeholder={L('搜索中文、拼音或缅语','စကားလုံး ရှာရန်')} aria-label={L('搜索单词','ရှာရန်')} style={{width:'100%',padding:12,borderRadius:12,marginBottom:16}} />
        {loading ? <p>{L('正在加载…','ဖွင့်နေသည်…')}</p> : error ? <p role="alert">{error}</p> : (
          <div className="tg-practical-phrase-list" style={{display:'grid',gap:12}}>
            {visible.map((item,i)=><article key={String(item.id || i)} className="tg-practical-phrase-item" style={{padding:'18px 20px',borderRadius:18,background:'var(--tg-card-bg,rgba(128,128,128,.07))',border:'1px solid rgba(128,128,128,.15)'}}>
              {item.subcategory && <div style={{fontSize:12,opacity:.6,marginBottom:8}}>{item.subcategory}</div>}
              <button type="button" onClick={()=>void readWordChinese(item)} aria-label={L('朗读','ဖတ်ရန်')+' '+item.hanzi} style={{display:'block',textAlign:'left',width:'100%',background:'none',border:0,padding:0,cursor:'pointer'}}>
                <strong lang="zh-CN" style={{fontSize:25,display:'block'}}>{item.hanzi}</strong>
                {item.pinyin && <span style={{display:'block',fontSize:15,marginTop:5,opacity:.75}}>{item.pinyin}</span>}
              </button>
              {item.burmese && <div lang="my" style={{fontSize:17,marginTop:12}}>{item.burmese}</div>}
              {practicalShowPhonetic && item.phonetic_my && <div lang="my" style={{fontSize:14,marginTop:7,opacity:.7}}>{item.phonetic_my}</div>}
            </article>)}
            {!visible.length && <p>{L('没有找到单词','မတွေ့ပါ')}</p>}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className={`tg-learning-reader tg-word-study-reader is-v19-word${desktopBackground === 'custom' && desktopBackgroundImage ? ' has-desktop-background-image' : ''}${portraitLive ? ' is-word-live-portrait' : ''}`}
      style={{
        '--word-desktop-bg': wordDesktopBackgroundColor(desktopBackground),
        '--word-desktop-image': desktopBackground === 'custom' && desktopBackgroundImage
          ? `url("${desktopBackgroundImage}")` : 'none',
      } as React.CSSProperties}>
      {!portraitLive && (
        <button type="button" className="tg-word-desktop-live-launch"
          onClick={openPortraitLiveWindow}
          aria-label={L('打开9比16竖屏直播窗口', '9:16 ဒေါင်လိုက် Live window ဖွင့်ရန်')}
          title={L('打开独立9:16竖屏窗口，供直播伴侣采集', '9:16 Live window ဖွင့်ရန်')}>
          <span aria-hidden="true">9:16</span>
          {L('竖屏直播', 'Live')}
        </button>
      )}
      {settingsOpen && (
        <section className="tg-word-settings-panel" id="tg-word-settings" role="dialog"
          aria-label={L('单词学习设置', 'စကားလုံး လေ့လာမှု ဆက်တင်')}>
          <div className="tg-word-settings-title">
            <strong>{L('单词学习设置', 'စကားလုံး လေ့လာမှု ဆက်တင်')}</strong>
            <button type="button" onClick={() => setSettingsOpen(false)}
              aria-label={L('关闭设置', 'ဆက်တင်ပိတ်ရန်')}>×</button>
          </div>
          <section className="tg-word-desktop-background-settings" aria-label={L('电脑阅读背景', 'ကွန်ပျူတာ နောက်ခံအရောင်')}>
            <strong>{L('电脑阅读背景', 'ကွန်ပျူတာ နောက်ခံအရောင်')}</strong>
            <div className="tg-word-desktop-background-swatches">
              {WORD_DESKTOP_BACKGROUND_OPTIONS.map(option => (
                <button type="button" key={option.id}
                  className={`tg-word-desktop-background-swatch${desktopBackground === option.id ? ' is-selected' : ''}`}
                  style={{ backgroundColor: option.color }}
                  aria-pressed={desktopBackground === option.id}
                  title={uiLanguage === 'my' ? option.my : option.zh}
                  aria-label={uiLanguage === 'my' ? option.my : option.zh}
                  onClick={() => {
                    setDesktopBackground(option.id);
                    try { localStorage.setItem(WORD_DESKTOP_BACKGROUND_KEY, option.id); } catch (_) { /* optional */ }
                  }}>
                  <span>{uiLanguage === 'my' ? option.my : option.zh}</span>
                </button>
              ))}
            </div>
            <div className="tg-word-desktop-background-actions">
              <input type="file" ref={desktopBackgroundFile} accept="image/jpeg,image/png,image/webp"
                className="tg-word-desktop-background-file" aria-label={L('上传本地背景图片', 'နောက်ခံပုံ ရွေးပါ')}
                onChange={async event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file || backgroundBusy) return;
                  setBackgroundBusy(true);
                  try {
                    const result = await prepareWordDesktopBackgroundImage(file);
                    try {
                      localStorage.setItem(WORD_DESKTOP_BACKGROUND_IMAGE_KEY, result);
                      localStorage.setItem(WORD_DESKTOP_BACKGROUND_KEY, 'custom');
                    } catch (_) {
                      showToast(L('本地存储空间不足，图片未保存', 'ဖိုင်သိမ်းရန် နေရာမလုံလောက်ပါ'));
                      return;
                    }
                    setDesktopBackgroundImage(result);
                    setDesktopBackground('custom');
                  } catch (error) {
                    showToast(error instanceof Error ? error.message : L('图片处理失败', 'ပုံပြင်ဆင်ခြင်း မအောင်မြင်ပါ'));
                  } finally {
                    setBackgroundBusy(false);
                  }
                }} />
              <button type="button" disabled={backgroundBusy}
                onClick={() => desktopBackgroundFile.current?.click()}>
                {backgroundBusy ? L('处理中…', 'လုပ်ဆောင်နေသည်…') : L('上传背景图片', 'နောက်ခံပုံ တင်ရန်')}
              </button>
              {desktopBackgroundImage && (
                <button type="button" onClick={() => {
                  setDesktopBackground('custom');
                  try { localStorage.setItem(WORD_DESKTOP_BACKGROUND_KEY, 'custom'); } catch (_) { /* optional */ }
                }} aria-pressed={desktopBackground === 'custom'}>
                  {L('使用已上传图片', 'သိမ်းထားသောပုံကို သုံးရန်')}
                </button>
              )}
              {desktopBackgroundImage && (
                <button type="button" onClick={() => {
                  setDesktopBackgroundImage('');
                  setDesktopBackground('sage');
                  try {
                    localStorage.removeItem(WORD_DESKTOP_BACKGROUND_IMAGE_KEY);
                    localStorage.setItem(WORD_DESKTOP_BACKGROUND_KEY, 'sage');
                  } catch (_) { /* optional */ }
                }}>{L('移除图片', 'ပုံဖယ်ရှားရန်')}</button>
              )}
            </div>
            <small>{L('只用于电脑浏览器，图片仅保存在本机，不上传服务器。', 'ကွန်ပျူတာအတွက်သာ။ ပုံကို ဤစက်တွင်သာ သိမ်းပါမည်။')}</small>
          </section>
          <p className="tg-word-settings-tip">
            {L('上下左右滑动切词；例句可以滚动，阅读位置自动保存。', 'အပေါ်အောက် သို့မဟုတ် ဘယ်ညာပွတ်ပြီး စကားလုံးပြောင်းပါ')}
          </p>
        </section>
      )}

      {loading ? <div className="tg-learning-state">{L('正在加载…', 'ဖွင့်နေသည်…')}</div> : word && (
        <>

          <section className={`tg-word-study-stage${cardMotion !== 'idle' ? ' is-switching' : ''}`} onWheel={switchByDesktopWheel}
            onTouchStart={(event) => {
              if (settingsOpen || strokeOpen || pronunciationOpen) return;
              const touch = event.changedTouches[0];
              const from = event.target instanceof Element ? event.target : null;
              const reading = from?.closest('.tg-word-back-content') as HTMLElement | null;
              touchStart.current = touch ? {
                x: touch.clientX, y: touch.clientY, at: Date.now(),
                scrollableBack: Boolean(reading && reading.scrollHeight > reading.clientHeight + 8),
                scrollTop: reading?.scrollTop || 0,
                scrollBottom: reading ? reading.scrollHeight - reading.clientHeight - reading.scrollTop : 0,
                didScroll: false,
                stageScrollable: event.currentTarget.scrollHeight > event.currentTarget.clientHeight + 8,
                stageScrollTop: event.currentTarget.scrollTop,
                inWordHead: Boolean(from?.closest('.tg-word-back-head')),
                fromButton: Boolean(from?.closest('input,select,textarea,a') || (from?.closest('button') && !from?.closest('.tg-word-back-content'))),
              } : null;
              suppressFlipClick.current = false;
            }}
            onTouchMove={(event) => {
              const started = touchStart.current;
              const touch = event.changedTouches[0];
              if (!started || !touch || started.fromButton) return;
              const diffX = started.x - touch.clientX;
              const diffY = started.y - touch.clientY;
              if (Math.hypot(diffX, diffY) > 12) suppressFlipClick.current = true;
              if (Math.abs(diffY) > 12 && Math.abs(diffY) > Math.abs(diffX) * 1.2) {
                // A long word/explanation is read by scrolling; a new swipe
                // at its edge switches words. Otherwise, up/down switches directly.
                const reading = wordScrollRef.current;
                if (!started.inWordHead && started.scrollableBack && reading) {
                  const next = getWordReadingScrollTop(
                    started.scrollTop, reading.scrollHeight, reading.clientHeight, diffY,
                  );
                  if (Math.abs(next - started.scrollTop) > 1) {
                    reading.scrollTop = next;
                    started.didScroll = true;
                  }
                }
                // The 9:16 sheet may exceed a short window. Drag the outer
                // stage when the inner reading pane has no further room.
                if (!started.didScroll && started.stageScrollable) {
                  const stage = event.currentTarget;
                  const nextStage = getWordReadingScrollTop(
                    started.stageScrollTop, stage.scrollHeight, stage.clientHeight, diffY,
                  );
                  if (Math.abs(nextStage - stage.scrollTop) > 1) {
                    stage.scrollTop = nextStage;
                    started.didScroll = true;
                  }
                }
                if (event.cancelable) event.preventDefault();
              }
            }}
            onTouchCancel={() => {
              touchStart.current = null;
              window.setTimeout(() => { suppressFlipClick.current = false; }, 100);
            }}
            onTouchEnd={(event) => {
              const started = touchStart.current;
              touchStart.current = null;
              if (!started || started.fromButton) return;
              const touch = event.changedTouches[0];
              if (!touch) return;
              const diffX = started.x - touch.clientX;
              const diffY = started.y - touch.clientY;
              const elapsed = Date.now() - started.at;
              const step = getWordSwipeStep(diffX, diffY, elapsed);
              if (step && (Math.abs(diffX) > Math.abs(diffY)*1.2 || shouldNavigateWord(step, started.inWordHead ? false : started.didScroll, elapsed))) {
                suppressFlipClick.current = true;
                moveCard(index + step, step > 0 ? 'up' : 'down');
                window.setTimeout(() => { suppressFlipClick.current = false; }, 320);
              } else if (Math.hypot(diffX, diffY) >= 13) {
                suppressFlipClick.current = true;
                window.setTimeout(() => { suppressFlipClick.current = false; }, 120);
              }
            }}>
            <div
              key={`${word.id}-${index}`}
              className={`tg-word-card-shell ${cardMotion}`}
            >
              <div className="tg-word-study-progress is-top"
                aria-label={L('学习进度 ', 'လေ့လာမှု ') + (index + 1) + '/' + words.length}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="tg-word-v9-inline-controls">
                <span className="standalone-word-level">{/^hsk[1-4]/.test(sourcePackId)?'HSK '+sourcePackId[3]+(sourcePackId.includes('_upper_')?' 上':sourcePackId.includes('_lower_')?' 下':''):sourcePackTitle}</span>
                <button type="button" className="standalone-word-auto" aria-pressed={autoReadEnabled} onClick={handleAutoReadToggle}
                  title={L('切换单词时自动播放已有录音','စကားလုံးပြောင်းလျှင် အသံဖိုင် ဖွင့်ရန်')}>
                  {L('自动','အလို')} {autoReadEnabled?'✓':'–'}
                </button>
                <select className="standalone-word-rate" aria-label={L('朗读语速','ဖတ်နှုန်း')} value={playbackRate}
                  onChange={event=>{const next=clampWordPlaybackRate(Number(event.target.value));setPlaybackRate(next);try{localStorage.setItem(WORD_PLAYBACK_RATE_KEY,String(next));}catch(_){}}}>
                  {[0.7,0.8,0.9,1,1.1,1.2].map(rate=><option key={rate} value={rate}>{rate.toFixed(1)}×</option>)}
                </select>
              </div>
              <div
                className="tg-word-flip-card is-single-face"
                role="region"
                tabIndex={0}
                aria-label={L('单词学习内容', 'စကားလုံး လေ့လာရန်')}
                onPointerDown={(event) => {
                  if (event.pointerType !== 'mouse' || event.button !== 0
                    || settingsOpen || strokeOpen || pronunciationOpen
                    || (event.target instanceof Element && event.target.closest('button'))) return;
                  mouseDragStart.current = { x: event.clientX, y: event.clientY, at: Date.now() };
                  try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) { /* unsupported */ }
                }}
                onPointerMove={(event) => {
                  const start = mouseDragStart.current;
                  if (!start || event.pointerType !== 'mouse') return;
                  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 13) {
                    suppressFlipClick.current = true;
                  }
                }}
                onPointerUp={(event) => {
                  const start = mouseDragStart.current;
                  mouseDragStart.current = null;
                  if (!start || event.pointerType !== 'mouse') return;
                  const dx = event.clientX - start.x;
                  const dy = event.clientY - start.y;
                  const vertical = Math.abs(dy) >= Math.abs(dx);
                  const distance = vertical ? dy : dx;
                  const threshold = vertical ? 65 : 85;
                  if (Math.abs(distance) >= threshold && Date.now() - start.at <= 1700) {
                    suppressFlipClick.current = true;
                    moveCard(index + (distance < 0 ? 1 : -1), distance < 0 ? 'up' : 'down');
                    window.setTimeout(() => { suppressFlipClick.current = false; }, 160);
                  } else if (Math.hypot(dx, dy) >= 13) {
                    window.setTimeout(() => { suppressFlipClick.current = false; }, 160);
                  }
                }}
                onPointerCancel={() => {
                  mouseDragStart.current = null;
                  window.setTimeout(() => { suppressFlipClick.current = false; }, 120);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    moveCard(index + 1, 'up');
                  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    moveCard(index - 1, 'down');
                  }
                }}

              >
                <div className="tg-word-flip-inner">
                  <article className={`tg-word-face tg-word-face-back${word.level === 'practical' ? ' is-practical-dictionary' : ''}`}>
                    <div className="tg-word-back-content" ref={wordScrollRef} onScroll={saveWordScroll}>
                      <div className="tg-word-v13-reading-stack">
                        <div className="tg-word-back-head tg-word-centered-head">
                        <div className="tg-word-single-heading">
                          <div className="tg-word-back-wordline">
                            {wordPinyin && <div className="tg-word-back-pinyin">{wordPinyin}</div>}
                            <button type="button" className="tg-word-back-title tg-word-tap-to-read" title={L('点击朗读单词', 'စကားလုံးကို နှိပ်ပြီး နားထောင်ရန်')} onClick={(event) => { event.stopPropagation(); if (word && !suppressFlipClick.current) void readWordChinese(word); }}>{word.hanzi}</button>
                          </div>
                        </div>
                        {burmeseTranslation && (
                          <div className="tg-word-back-burmese">{burmeseTranslation}</div>
                        )}
                        {word.phonetic_my && (
                          <div className="tg-word-single-phonetic">
                            <span>{word.phonetic_my}</span>
                          </div>
                        )}

                      </div>

                      {word.level === 'practical' && word.subcategory && (
                        <div className="tg-word-practical-subcategory">
                          <span>{L('实用场景', 'အသုံးပြုရာ အခြေအနေ')} · {word.subcategory_id}</span>
                          <strong>{word.subcategory}</strong>
                        </div>
                      )}

                      {(secondaryDefinition || word.part_of_speech) && (
                        <section className="tg-word-flat-section is-meaning">
                          <div className="tg-word-definition-line">
                            {word.part_of_speech && <small>{word.part_of_speech}</small>}
                            {secondaryDefinition && <strong>{secondaryDefinition}</strong>}
                          </div>
                        </section>
                      )}

                      {breakdown.length > 0 && (
                        <section className="tg-word-flat-section is-breakdown">
                          <div className="tg-word-section-title">{L('拆解', 'စကားလုံးခွဲခြမ်း')}</div>
                          <div className="tg-word-breakdown-items">
                            {breakdown.map((item, breakdownIndex) => (
                              <div key={`${item.text}-${breakdownIndex}`}>
                                <strong>{item.text}</strong>
                                {item.pinyin && <small>{item.pinyin}</small>}
                                {item.burmese && <em>{item.burmese}</em>}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      {collocations.length > 0 && (
                        <section className="tg-word-flat-section is-collocations">
                          <div className="tg-word-section-title">{L('搭配', 'တွဲဖက်အသုံး')}</div>
                          <div className="tg-word-collocation-items">
                            {collocations.map((item, collocationIndex) => (
                              <button
                                key={`${item}-${collocationIndex}`}
                                type="button"
                                className={activeCollocationIndex === collocationIndex ? 'is-speaking' : ''}
                                title={L('点击朗读', 'နှိပ်ပြီး နားထောင်ရန်')}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (suppressFlipClick.current) return;
                                  void readCollocationChinese(item, collocationsMy[collocationIndex], collocationIndex);
                                }}
                              >
                                <strong>{item}</strong>
                                {collocationsPinyin[collocationIndex] && <small>{collocationsPinyin[collocationIndex]}</small>}
                                {collocationsMy[collocationIndex] && <em>{collocationsMy[collocationIndex]}</em>}
                              </button>
                            ))}
                          </div>
                        </section>
                      )}

                      {examples.length > 0 && (
                      <section className="tg-word-flat-section is-examples">
                        <div className="tg-word-example-lines">
                          {examples.length > 0 ? examples.map((example, exampleIndex) => (
                            <button
                              key={`${example.hanzi}-${exampleIndex}`}
                              type="button"
                              className={activeExampleIndex === exampleIndex ? 'is-speaking' : ''}
                              onClick={(event) => {
                                event.stopPropagation();
                                if (suppressFlipClick.current) return;
                                void readExampleChinese(example, exampleIndex);
                              }}
                            >
                              <i>{exampleIndex + 1}</i>
                              <span>
                                <strong>{example.hanzi}</strong>
                                {(example.pinyin || generatedPinyin[String(example.hanzi || '')]) && (
                                  <small>{example.pinyin || generatedPinyin[String(example.hanzi || '')]}</small>
                                )}
                                {example.burmese && <em>{example.burmese}</em>}
                              </span>
                              <SpeakerSmallIcon />
                            </button>
                          )) : (
                            <div className="tg-word-empty-line">{L('这个词暂时没有例句', 'ဤစကားလုံးအတွက် ဥပမာဝါကျ မရှိသေးပါ')}</div>
                          )}
                        </div>
                      </section>
                      )}
                      </div>
                    </div>
                  </article>
                </div>
              </div>
              <div className="tg-word-v10-bottom-counter" role="status"
                aria-label={L('当前单词', 'လက်ရှိစကားလုံး') + ' ' + (index + 1) + '/' + words.length}>
                {index + 1}<span> / {words.length}</span>
              </div>
              <nav className={`tg-word-side-actions tg-word-v7-bottom-actions${onAskTutor ? " has-tutor" : ""}`}
            aria-label={L('单词操作', 'စကားလုံး လုပ်ဆောင်ချက်များ')}>
<button
              type="button"
              className={`tg-word-side-button${favorite ? ' is-on' : ''}`}
              onClick={toggleFavorite}
              aria-label={favorite ? L('取消收藏', 'သိမ်းထားမှု ပယ်ရန်') : L('收藏当前单词', 'လက်ရှိစကားလုံး သိမ်းရန်')}
              title={favorite ? L('取消收藏', 'သိမ်းထားမှု ပယ်ရန်') : L('收藏', 'သိမ်းရန်')}
            >
              <FavoriteIcon filled={favorite} />

            </button>
<button
              type="button"
              className="tg-word-side-button"
              onClick={() => {
                if (!word) return;
                stopAllWordAudio();
                unlockLearningAudio();
                setStrokeOpen(true);
              }}
              aria-label={L('查看笔顺', 'စာလုံးရေးအစီအစဉ် ကြည့်ရန်')}
              title={L('笔顺', 'စာလုံးရေးအစီအစဉ်')}
            >
              <StrokeIcon />

            </button>
<button
              type="button"
              className="tg-word-side-button"
              onClick={() => {
                stopAllWordAudio();
                setPronunciationOpen(true);
              }}
              aria-label={L('发音对比', 'အသံထွက် နှိုင်းယှဉ်ရန်')}
              title={L('发音对比', 'အသံထွက် နှိုင်းယှဉ်')}
            >
              <WordPronunciationCompareIcon />

            </button>
<button
              type="button"
              className={`tg-word-side-button is-spelling${spelling ? ' is-active' : ''}`}
              onClick={() => { if (word) { stopAllWordAudio(); void playPinyinSpelling(word); } }}
              aria-label={L('拼读当前单词', 'စကားလုံး အသံခွဲဖတ်ရန်')}
              title={L('拼读', 'အသံခွဲဖတ်')}
            >
              <span className="tg-word-side-spelling-symbol" aria-hidden="true">拼</span>
            </button>
              {onAskTutor && word && <button type="button" className="tg-word-side-button" onClick={() => {
                stopAllWordAudio();
                onAskTutor({id:sourcePackId+':'+String(word.id),cn:word.hanzi,py:word.pinyin||generatedPinyin[word.hanzi]||'',tr:word.burmese||'',packTitle:sourcePackTitle,examples:(word.examples||[]).slice(0,4)});
              }} aria-label={L('问 AI','AI ကိုမေးမယ်')} title={L('问 AI','AI ကိုမေးမယ်')}><span className="tg-word-side-spelling-symbol">AI</span></button>}
              </nav>
            </div>
          </section>
        </>
      )}

      {error && <div className="tg-learning-state tg-learning-state-error">{error}</div>}
      {toast && <div className="tg-word-share-toast" role="status">{toast}</div>}

      {word && (
        <>
          <TelegramHanziStrokeModal
            open={strokeOpen}
            word={word.hanzi}
            pinyin={wordPinyin}
            onClose={() => setStrokeOpen(false)}
          />
          {pronunciationOpen && (
            <TelegramWordPronunciationCompare
              open
              word={word}
              onClose={() => setPronunciationOpen(false)}
            />
          )}
        </>
      )}
    </main>
  );
}

export function LearningTopBar({ title, onBack, trailing }: { title: string; onBack: () => void; trailing?: string }) {
  const uiLanguage = useTelegramUILanguage();
  const L = (zh: string, my: string) => uiText(uiLanguage, zh, my);

  return (
    <header className="tg-learning-topbar is-learning-home-enabled">
      <button onClick={onBack} aria-label={L('返回', 'ပြန်သွားရန်')}>‹</button>
      <div className="tg-learning-header-center">
        <TalkamiLearningHomeButton />
        <strong>{title}</strong>
      </div>
      <span>{trailing || ''}</span>
    </header>
  );
}


