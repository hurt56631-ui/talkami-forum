import { rememberLearningActivity } from './TalkamiLearningContinue';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PINYIN_BASIC_AUDIO_SEEDS,
  PINYIN_FINALS,
  PINYIN_INITIALS,
  PINYIN_SYLLABLES,
  PINYIN_TONES,
} from './TelegramPinyinData';
import { uiText, useTelegramUILanguage } from './TelegramUILanguage';
import './telegram_pinyin_learning.css';

export type PinyinGroupKey = 'initials' | 'finals' | 'whole' | 'tones';

type Props = {
  initialGroup: PinyinGroupKey;
  onBack: () => void;
};

type PinyinItem = {
  id: string;
  label: string;
  audioId: string;
};

type PinyinGroup = {
  key: PinyinGroupKey;
  title: string;
  subtitle: string;
  items: PinyinItem[];
};

type RecorderMode = 'idle' | 'recording';

const SPEED_STORAGE_KEY = 'talkami_tg_pinyin_speed_v3';
const LEGACY_SPEED_STORAGE_KEY = 'talkami_tg_pinyin_speed_v2';
const GROUP_STORAGE_KEY = 'talkami_tg_pinyin_group';
const ITEM_STORAGE_PREFIX = 'talkami_tg_pinyin_item_';
const MIN_SPEED = 0.4;
const MAX_SPEED = 1.0;
const DEFAULT_SPEED = 0.9;

function groupItems(values: readonly string[], audioGroup: 'initials' | 'finals' | 'syllables' | 'tones'): PinyinItem[] {
  return values.map((label) => ({
    id: label,
    label,
    audioId: `${audioGroup}:${label}`,
  }));
}

const PINYIN_GROUPS: Record<PinyinGroupKey, PinyinGroup> = {
  initials: { key: 'initials', title: '声母', subtitle: '23 个', items: groupItems(PINYIN_INITIALS, 'initials') },
  finals: { key: 'finals', title: '韵母', subtitle: '24 个', items: groupItems(PINYIN_FINALS, 'finals') },
  whole: { key: 'whole', title: '整体认读', subtitle: '16 个', items: groupItems(PINYIN_SYLLABLES, 'syllables') },
  tones: { key: 'tones', title: '声调', subtitle: '160 个', items: groupItems(PINYIN_TONES, 'tones') },
};

const PINYIN_AUDIO_SEED_BY_ID = new Map(PINYIN_BASIC_AUDIO_SEEDS.map((seed) => [seed.id, seed]));

function EarIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0" />
      <path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" />
    </svg>
  );
}

function SpeakerWaveIcon() {
  return (
    <svg viewBox="0 0 28 24" width="24" height="20" aria-hidden="true">
      <path d="M3.5 10v4h4.1l4.7 3.6V6.4L7.6 10H3.5Z" fill="currentColor" />
      <path className="wave wave-1" d="M15.2 8.7c1.1.8 1.7 1.9 1.7 3.3s-.6 2.5-1.7 3.3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path className="wave wave-2" d="M18.4 6.2c1.9 1.5 3 3.4 3 5.8s-1.1 4.3-3 5.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path className="wave wave-3" d="M21.5 4.1c2.3 2 3.5 4.6 3.5 7.9s-1.2 5.9-3.5 7.9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="9" y="3.6" width="6" height="10.8" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6 11.5a6 6 0 0 0 12 0M12 18v2.8M8.8 20.8h6.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M8.5 6.8v10.4L17 12 8.5 6.8Z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M8.4 6.4v11.2M15.6 6.4v11.2" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M20 11a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function formatSeconds(value: number): string {
  const seconds = Math.round(Math.max(0, Number.isFinite(value) ? value : 0)) % 60;
  return `00:${seconds < 10 ? `0${seconds}` : seconds}`;
}

function clampSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPEED;
  return Math.max(MIN_SPEED, Math.min(MAX_SPEED, Number(value.toFixed(2))));
}

function readSavedSpeed(): number {
  try {
    const raw = localStorage.getItem(SPEED_STORAGE_KEY);
    if (raw != null) return clampSpeed(Number(raw));
    // Migrate from the old 0.5x default; preserve other chosen speeds.
    const oldSpeed = localStorage.getItem(LEGACY_SPEED_STORAGE_KEY);
    return oldSpeed != null && Number(oldSpeed) !== 0.5
      ? clampSpeed(Number(oldSpeed))
      : DEFAULT_SPEED;
  } catch (_) {
    return DEFAULT_SPEED;
  }
}

function readSavedItem(group: PinyinGroupKey, items: PinyinItem[]): string {
  try {
    const saved = localStorage.getItem(`${ITEM_STORAGE_PREFIX}${group}`) || '';
    if (saved && items.some((item) => item.id === saved)) return saved;
  } catch (_) { /* noop */ }
  return items[0]?.id || '';
}

function triggerPinyinHaptic() {
  try {
    const feedback = (window as any)?.Telegram?.WebApp?.HapticFeedback;
    if (feedback?.selectionChanged) return feedback.selectionChanged();
    if (feedback?.impactOccurred) return feedback.impactOccurred('light');
  } catch (_) { /* fallback below */ }
  try { if (navigator.vibrate) navigator.vibrate(12); } catch (_) { /* noop */ }
}

function animatePinyinButton(button: HTMLButtonElement) {
  try {
    button.animate(
      [
        { transform: 'scale(1)', boxShadow: '0 6px 16px rgba(39,46,74,.045)' },
        { transform: 'scale(.92)', boxShadow: '0 3px 8px rgba(39,46,74,.04)' },
        { transform: 'scale(1.055)', boxShadow: '0 0 0 6px rgba(126,105,220,.10), 0 10px 22px rgba(99,82,190,.12)' },
        { transform: 'scale(1)', boxShadow: '0 6px 16px rgba(39,46,74,.045)' },
      ],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  } catch (_) { /* CSS :active remains the fallback */ }
}

export default function TelegramPinyinLearning({ initialGroup, onBack }: Props) {
  const uiLanguage = useTelegramUILanguage();
  const L = (zh: string, my: string) => uiText(uiLanguage, zh, my);
  const groupTitle = (key: PinyinGroupKey) => ({
    initials: L('声母', 'ဗျည်း'),
    finals: L('韵母', 'သရ'),
    whole: L('整体认读', 'တစ်လုံးတည်းဖတ်'),
    tones: L('声调', 'အသံအနိမ့်အမြင့်'),
  }[key]);
  const groupSubtitle = (key: PinyinGroupKey) => ({
    initials: L('23 个', '23 ခု'),
    finals: L('24 个', '24 ခု'),
    whole: L('16 个', '16 ခု'),
    tones: L('160 个', '160 ခု'),
  }[key]);
  const initialItems = PINYIN_GROUPS[initialGroup].items;
  const [group, setGroup] = useState<PinyinGroupKey>(initialGroup);
  const [panelOpen,setPanelOpen]=useState(false);
  const [selectedItemID, setSelectedItemID] = useState(() => readSavedItem(initialGroup, initialItems));
  const [speed, setSpeed] = useState(readSavedSpeed);
  const [autoPlay, setAutoPlay] = useState(false);
  const [autoPlayProgress, setAutoPlayProgress] = useState('');
  const [recordedURL, setRecordedURL] = useState('');
  const [recorderMode, setRecorderMode] = useState<RecorderMode>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [error, setError] = useState('');
  const [isOriginalPlaying, setIsOriginalPlaying] = useState(false);
  const [playingItemID, setPlayingItemID] = useState('');
  const [isRecordedPlaying, setIsRecordedPlaying] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordedAudioRef = useRef<HTMLAudioElement | null>(null);
  const originalAudioRef = useRef<HTMLAudioElement | null>(null);
  const speedRef = useRef(speed);
  const tapPlaybackRunRef = useRef(0);
  const recordedURLRef = useRef('');
  const discardRecordingRef = useRef(false);
  const autoPlayRunRef = useRef(0);
  const currentGroup = PINYIN_GROUPS[group];
  const items = currentGroup.items;
  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedItemID) || items[0],
    [items, selectedItemID],
  );
  useEffect(() => {
    autoPlayRunRef.current += 1;
    setAutoPlay(false);
    setAutoPlayProgress('');
    try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
    const nextGroup = PINYIN_GROUPS[initialGroup];
    setGroup(initialGroup);
    setPanelOpen(false);
    setSelectedItemID(readSavedItem(initialGroup, nextGroup.items));
  }, [initialGroup]);

  useEffect(() => {
    recordedURLRef.current = recordedURL;
  }, [recordedURL]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    try { localStorage.setItem(GROUP_STORAGE_KEY, group); } catch (_) { /* noop */ }
    rememberLearningActivity({ kind: 'pinyin', group });
  }, [group]);

  useEffect(() => {
    const releaseMicrophone = () => {
      autoPlayRunRef.current += 1;
      setAutoPlay(false);
      setAutoPlayProgress('');
      discardRecordingRef.current = true;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch (_) { /* noop */ }
      }
      const stream = streamRef.current;
      streamRef.current = null;
      if (stream) stream.getTracks().forEach((track) => { try { track.stop(); } catch (_) { /* noop */ } });
      mediaRecorderRef.current = null;
      if (timerRef.current != null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecorderMode('idle');
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') releaseMicrophone();
    };

    window.addEventListener('pagehide', releaseMicrophone);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', releaseMicrophone);
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseMicrophone();
      try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
      try { recordedAudioRef.current?.pause(); } catch (_) { /* noop */ }
      if (recordedURLRef.current) URL.revokeObjectURL(recordedURLRef.current);
    };
  }, []);

  const stopRecordingStream = () => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) stream.getTracks().forEach((track) => { try { track.stop(); } catch (_) { /* noop */ } });
    mediaRecorderRef.current = null;
  };

  const clearRecorded = () => {
    try { recordedAudioRef.current?.pause(); } catch (_) { /* noop */ }
    setIsRecordedPlaying(false);
    if (recordedURLRef.current) URL.revokeObjectURL(recordedURLRef.current);
    recordedURLRef.current = '';
    setRecordedURL('');
    setRecordSeconds(0);
  };

  const stopRecord = (discard = false) => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    discardRecordingRef.current = discard;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch (_) { /* noop */ }
    }
    stopRecordingStream();
    setRecorderMode('idle');
  };

  const syncOriginalAudioState = (audio: HTMLAudioElement, itemID: string) => {
    audio.onplay = () => {
      setPlayingItemID(itemID);
      setIsOriginalPlaying(true);
    };
    const stop = () => {
      setIsOriginalPlaying(false);
      setPlayingItemID((current) => current === itemID ? '' : current);
    };
    audio.onpause = stop;
    audio.onended = stop;
  };

  const applyPlaybackSpeed = (audio: HTMLAudioElement) => {
    const rate = clampSpeed(speedRef.current);
    // Some Telegram/Chromium builds reset playbackRate during load(). Setting
    // both values, and reapplying after metadata arrives, makes the speed
    // control affect the real MP3/WAV audio instead of only changing the UI.
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    (audio as any).preservesPitch = true;
  };

  const syncRecordedAudioState = (audio: HTMLAudioElement) => {
    audio.onplay = () => setIsRecordedPlaying(true);
    audio.onpause = () => setIsRecordedPlaying(false);
    audio.onended = () => setIsRecordedPlaying(false);
  };

  const playAudioURL = async (url: string, itemID: string) => {
    if (!originalAudioRef.current) originalAudioRef.current = new Audio();
    const audio = originalAudioRef.current;
    audio.pause();
    audio.preload = 'auto';
    const newSource = audio.getAttribute('src') !== url;
    if (newSource) audio.src = url;
    try { audio.currentTime = 0; } catch (_) { /* wait for metadata */ }
    syncOriginalAudioState(audio, itemID);
    audio.onloadedmetadata = () => applyPlaybackSpeed(audio);
    applyPlaybackSpeed(audio);
    // Reuse the existing buffer when the same sound is tapped again.
    if (newSource) audio.load();
    await audio.play();
    applyPlaybackSpeed(audio);
  };

  const playAudioURLToEnd = (url: string, itemID: string): Promise<boolean> => new Promise((resolve, reject) => {
    if (!originalAudioRef.current) originalAudioRef.current = new Audio();
    const audio = originalAudioRef.current;
    audio.pause();
    audio.preload = 'auto';
    const newSource = audio.getAttribute('src') !== url;
    if (newSource) audio.src = url;
    try { audio.currentTime = 0; } catch (_) { /* wait for metadata */ }
    syncOriginalAudioState(audio, itemID);
    audio.onloadedmetadata = () => applyPlaybackSpeed(audio);
    applyPlaybackSpeed(audio);

    let settled = false;
    const cleanup = () => {
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('error', onError);
    };
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const onEnded = () => finish(true);
    const onPause = () => finish(false);
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('原音加载失败'));
    };

    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('error', onError);
    if (newSource) audio.load();
    applyPlaybackSpeed(audio);
    audio.play().then(() => applyPlaybackSpeed(audio)).catch((err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });
  });

  const playKnownPinyinSources = async (item: PinyinItem, skipURL = '', tapRunID = 0): Promise<boolean> => {
    const seed = PINYIN_AUDIO_SEED_BY_ID.get(item.audioId);
    if (!seed) return false;
    const candidates = [seed.streamUrl, seed.fallbackUrl].filter((url): url is string => Boolean(url && url !== skipURL));
    for (const url of candidates) {
      if (tapRunID && tapRunID !== tapPlaybackRunRef.current) return false;
      try {
        // Start play() during the original click; no asynchronous manifest lookup.
        await playAudioURL(url, item.id);
        return true;
      } catch (_) {
        if (tapRunID && tapRunID !== tapPlaybackRunRef.current) return false;
        // Only the latest tap may try another recording.
      }
    }
    return false;
  };

  const playItemImmediately = async (item: PinyinItem) => {
    const tapRunID = ++tapPlaybackRunRef.current;
    setError('');
    try { recordedAudioRef.current?.pause(); } catch (_) { /* noop */ }
    try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
    setIsRecordedPlaying(false);
    setIsOriginalPlaying(false);

    // Static same-origin MP3 addresses are known in advance. The tap handler
    // can start the audio synchronously instead of awaiting a resolver.
    if (await playKnownPinyinSources(item, '', tapRunID)) return;
    if (tapRunID === tapPlaybackRunRef.current) setPlayingItemID('');
    if (tapRunID === tapPlaybackRunRef.current) setError(L('原音暂不可用，请联网后重试。','မူရင်းအသံ မရနိုင်သေးပါ။ အင်တာနက်ဖြင့် ထပ်စမ်းပါ။'));
    // Never use potentially incorrect TTS for isolated pinyin.
  };

  const stopAutoPlay = (pauseOriginal = true) => {
    autoPlayRunRef.current += 1;
    setAutoPlay(false);
    setAutoPlayProgress('');
    if (pauseOriginal) {
      try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
      setIsOriginalPlaying(false);
    }
  };

  const playItemToEnd = async (item: PinyinItem, runID: number): Promise<boolean> => {
    const seed = PINYIN_AUDIO_SEED_BY_ID.get(item.audioId);
    if (!seed) return false;
    for (const url of [seed.streamUrl, seed.fallbackUrl].filter(Boolean)) {
      if (autoPlayRunRef.current !== runID) return false;
      try {
        if (await playAudioURLToEnd(url, item.id)) return true;
      } catch (_) { /* try the next pinned MP3 */ }
    }
    return false;
  };

  const startSequentialAutoPlay = async () => {
    if (!selectedItem || !items.length) return;
    tapPlaybackRunRef.current += 1;
    if (recorderMode === 'recording') stopRecord(true);
    clearRecorded();
    try { recordedAudioRef.current?.pause(); } catch (_) { /* noop */ }
    try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
    setIsRecordedPlaying(false);
    setError('');

    const runID = autoPlayRunRef.current + 1;
    autoPlayRunRef.current = runID;
    setAutoPlay(true);

    // "自动" always means a complete pass through the current group:
    // b → p → m → f ... / 1 → 2 → 3 ... regardless of the currently selected card.
    let failedCount = 0;

    for (let index = 0; index < items.length; index += 1) {
      if (autoPlayRunRef.current !== runID) return;
      const item = items[index];
      setSelectedItemID(item.id);
      setAutoPlayProgress(`${index + 1}/${items.length}`);
      try { localStorage.setItem(`${ITEM_STORAGE_PREFIX}${group}`, item.id); } catch (_) { /* noop */ }

      const completed = await playItemToEnd(item, runID);
      if (autoPlayRunRef.current !== runID) return;
      if (!completed) failedCount += 1;
    }

    if (autoPlayRunRef.current !== runID) return;
    setAutoPlay(false);
    setAutoPlayProgress('');
    setIsOriginalPlaying(false);
    // Missing network sources should not leave a warning banner on the lesson.
    // Auto play simply skips unavailable recordings.
    setError('');
    void failedCount;
  };

  const playOriginal = async () => {
    setError('');
    if (!selectedItem) return;
    try { recordedAudioRef.current?.pause(); } catch (_) { /* noop */ }
    setIsRecordedPlaying(false);

    if (autoPlay) {
      stopAutoPlay(true);
      return;
    }

    if (isOriginalPlaying && originalAudioRef.current) {
      originalAudioRef.current.pause();
      return;
    }

    const tapRunID = ++tapPlaybackRunRef.current;
    if (await playKnownPinyinSources(selectedItem, '', tapRunID)) return;
    if (tapRunID === tapPlaybackRunRef.current) setPlayingItemID('');
  };

  const playRecorded = async () => {
    setError('');
    if (!recordedURL) return;
    stopAutoPlay(true);
    try {
      try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
      setIsOriginalPlaying(false);
      if (!recordedAudioRef.current) recordedAudioRef.current = new Audio();
      const audio = recordedAudioRef.current;
      syncRecordedAudioState(audio);
      if (isRecordedPlaying) {
        audio.pause();
        return;
      }
      audio.pause();
      audio.src = recordedURL;
      audio.currentTime = 0;
      await audio.play();
    } catch (err: any) {
      setError(err?.message || L('录音回放失败', 'အသံဖမ်းထားတာ ပြန်ဖွင့်မရပါ'));
    }
  };

  const startRecord = async () => {
    setError('');
    stopAutoPlay(true);
    clearRecorded();
    try { originalAudioRef.current?.pause(); } catch (_) { /* noop */ }
    try { recordedAudioRef.current?.pause(); } catch (_) { /* noop */ }
    setIsOriginalPlaying(false);
    setIsRecordedPlaying(false);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(L('当前 Telegram 环境不支持录音', 'လက်ရှိ Telegram တွင် အသံဖမ်းခြင်း မပံ့ပိုးပါ'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      discardRecordingRef.current = false;
      setRecordSeconds(0);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        if (timerRef.current != null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRecorderMode('idle');
        stopRecordingStream();
        const shouldDiscard = discardRecordingRef.current;
        discardRecordingRef.current = false;
        const blob = new Blob(chunksRef.current, { type: chunksRef.current[0]?.type || 'audio/webm' });
        chunksRef.current = [];
        if (shouldDiscard) return;
        if (!blob.size) {
          setError(L('录音时间太短，请重试', 'အသံဖမ်းချိန်တိုလွန်းသည်။ ထပ်စမ်းပါ'));
          return;
        }
        const url = URL.createObjectURL(blob);
        recordedURLRef.current = url;
        setRecordedURL(url);
      };

      recorder.start();
      setRecorderMode('recording');
      // Never schedule recorder side effects inside a React state updater:
      // Strict Mode can invoke updater functions more than once.
      let elapsedSeconds = 0;
      timerRef.current = window.setInterval(() => {
        elapsedSeconds += 1;
        setRecordSeconds(elapsedSeconds);
        if (elapsedSeconds >= 8) stopRecord();
      }, 1000);
    } catch (err: any) {
      setRecorderMode('idle');
      stopRecordingStream();
      setError(err?.message || L('无法使用麦克风', 'မိုက်ခရိုဖုန်း အသုံးမပြုနိုင်ပါ'));
    }
  };

  const handlePrimaryAction = () => {
    if (recorderMode === 'recording') return stopRecord();
    if (recordedURL) return void playRecorded();
    void startRecord();
  };

  const handleSpeedChange = (value: number) => {
    const next = clampSpeed(value);
    speedRef.current = next;
    setSpeed(next);
    try { localStorage.setItem(SPEED_STORAGE_KEY, String(next)); } catch (_) { /* noop */ }
    if (originalAudioRef.current) {
      originalAudioRef.current.defaultPlaybackRate = next;
      originalAudioRef.current.playbackRate = next;
      (originalAudioRef.current as any).preservesPitch = true;
    }
  };

  const toggleAutoPlay = () => {
    triggerPinyinHaptic();
    if (autoPlay) {
      stopAutoPlay(true);
      return;
    }
    void startSequentialAutoPlay();
  };

  const selectAndPlay = (item: PinyinItem) => {
    setPanelOpen(true);
    stopAutoPlay(true);
    if (recorderMode === 'recording') stopRecord(true);
    setSelectedItemID(item.id);
    try { localStorage.setItem(`${ITEM_STORAGE_PREFIX}${group}`, item.id); } catch (_) { /* noop */ }
    clearRecorded();
    void playItemImmediately(item);
  };

  const gridRef = useRef<HTMLDivElement | null>(null);
  const swipeStart = useRef<{x:number;y:number;at:number}|null>(null);
  const suppressTapUntil = useRef(0);
  const changeGroup = (key: PinyinGroupKey) => {
    if (key === group) return;
    triggerPinyinHaptic();
    stopAutoPlay(true);
    if (recorderMode === 'recording') stopRecord(true);
    clearRecorded();
    setError('');

    const nextGroup = PINYIN_GROUPS[key];
    const nextID = readSavedItem(key, nextGroup.items);
    const nextItem = nextGroup.items.find((item) => item.id === nextID) || nextGroup.items[0];
    setGroup(key);
    setPanelOpen(false);
    setSelectedItemID(nextID);
    if(gridRef.current) gridRef.current.scrollTop=0;
    try { localStorage.setItem(GROUP_STORAGE_KEY, key); } catch (_) { /* noop */ }
    // Selecting a group never starts audio or opens the practice dock.
  };

  const statusText = recorderMode === 'recording'
    ? L('录音中 · 点中间按钮结束', 'အသံဖမ်းနေသည် · အလယ်ခလုတ်နှိပ်ပြီး ရပ်ပါ')
    : autoPlay
      ? `${L('逐个朗读中', 'တစ်ခုချင်းဖတ်နေသည်')}${autoPlayProgress ? ` · ${autoPlayProgress}` : ''}`
      : recordedURL
        ? (isRecordedPlaying ? L('正在播放你的录音', 'သင့်အသံကို ပြန်ဖွင့်နေသည်') : L('已录好 · 点中间按钮播放', 'အသံဖမ်းပြီး · အလယ်ခလုတ်နှိပ်ပြီး ဖွင့်ပါ'))
        : L('准备跟读', 'လိုက်ဖတ်ရန် အသင့်');

  const primaryButtonLabel = recorderMode === 'recording'
    ? L('结束录音', 'အသံဖမ်းခြင်း ရပ်ရန်')
    : recordedURL
      ? (isRecordedPlaying ? L('暂停自己的录音', 'ကိုယ့်အသံကို ခဏရပ်ရန်') : L('播放自己的录音', 'ကိုယ့်အသံကို ဖွင့်ရန်'))
      : L('开始录音', 'အသံဖမ်းရန်');

  const bottomTip = autoPlay
    ? L('正在按顺序逐个朗读，点自动播放可停止', 'အစဉ်လိုက် တစ်ခုချင်းဖတ်နေသည်။ အလိုအလျောက်ကိုနှိပ်ပြီး ရပ်နိုင်သည်')
    : recordedURL
      ? L('原音和跟读可以反复对比', 'မူရင်းအသံနှင့် ကိုယ့်အသံကို အကြိမ်ကြိမ် နှိုင်းယှဉ်နိုင်သည်')
      : L('点中间按钮开始跟读', 'အလယ်ခလုတ်နှိပ်ပြီး လိုက်ဖတ်ပါ');

  return (
    <main className={`tg-learning-library tg-pinyin-learning-page ${group === 'tones' ? 'is-tones' : ''}${panelOpen?' has-practice-panel':''}`}>
      <div className="tg-pinyin-tabs" role="tablist" aria-label={L('拼音分组', 'ပင်ယင် အုပ်စု')}>
        {(['initials', 'finals', 'whole', 'tones'] as PinyinGroupKey[]).map((key) => (
          <button key={key} type="button" className={group === key ? 'active' : ''} role="tab" aria-selected={group===key} onClick={() => changeGroup(key)}>
            {groupTitle(key)}
          </button>
        ))}
      </div>

      <div ref={gridRef} className="tg-pinyin-grid-scroll"
        onTouchStart={(event)=>{const t=event.touches[0];swipeStart.current=event.touches.length===1&&t?{x:t.clientX,y:t.clientY,at:Date.now()}:null;}}
        onTouchCancel={()=>{swipeStart.current=null;}}
        onTouchEnd={(event)=>{
          const a=swipeStart.current;swipeStart.current=null;const t=event.changedTouches[0];if(!a||!t)return;
          const dx=t.clientX-a.x,dy=t.clientY-a.y;
          if(Date.now()-a.at>1200||Math.abs(dx)<55||Math.abs(dx)<Math.abs(dy)*1.5)return;
          suppressTapUntil.current=Date.now()+400;
          const keys:PinyinGroupKey[]=['initials','finals','whole','tones'];
          const next=keys[keys.indexOf(group)+(dx<0?1:-1)];
          if(next)changeGroup(next);
        }}
        onClickCapture={(event)=>{if(Date.now()<suppressTapUntil.current){event.preventDefault();event.stopPropagation();}}}>
        <section className={`tg-pinyin-grid tg-pinyin-grid-${group}`}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={panelOpen&&selectedItem?.id === item.id ? 'active' : ''}
              onClick={(event) => {
                triggerPinyinHaptic();
                animatePinyinButton(event.currentTarget);
                selectAndPlay(item);
              }}
              aria-label={`${item.label}，${L('选择并播放原音', 'ရွေးပြီး မူရင်းအသံဖွင့်ရန်')}`}
            >
              <strong>{item.label}</strong>
              {playingItemID === item.id && isOriginalPlaying && (
                <span className="tg-pinyin-card-playing" aria-hidden="true">
                  <SpeakerWaveIcon />
                </span>
              )}
            </button>
          ))}
        </section>
      </div>

      {panelOpen && selectedItem && (
        <section className={`tg-pinyin-bottom-panel ${recorderMode === 'recording' ? 'is-recording-session' : ''} ${autoPlay ? 'is-autoplaying' : ''}`}>
          <button type="button" className="standalone-pinyin-dismiss" onClick={()=>{stopAutoPlay(true);if(recorderMode==='recording')stopRecord(true);clearRecorded();setPanelOpen(false)}} aria-label={L('关闭练习面板','လေ့ကျင့်ခန်း ပိတ်ရန်')}>×</button>

          <div className="tg-pinyin-focus-row">
            <div className="tg-pinyin-selected-block">
              <span>{groupTitle(group)}</span>
              <strong key={selectedItem.id} className="tg-pinyin-focus-letter">{selectedItem.label}</strong>
            </div>

            <div className={`tg-pinyin-recorder-status ${recorderMode === 'recording' ? 'is-live' : recordedURL ? 'is-ready' : ''}`} aria-live="polite">
              <div className={`tg-pinyin-live-bars ${recorderMode === 'recording' ? 'is-visible' : ''}`} aria-hidden="true">
                <i /><i /><i /><i /><i />
              </div>
              <div className="tg-pinyin-recorder-status-copy">
                <span>{statusText}</span>
                <b>{formatSeconds(recordSeconds)}</b>
              </div>
            </div>
          </div>

          <div className="tg-pinyin-control-row">
            <div className="tg-pinyin-listen-cluster">
              <button
                type="button"
                className={`tg-pinyin-panel-action is-ear ${isOriginalPlaying ? 'is-playing' : ''}`}
                onClick={() => { void playOriginal(); }}
                aria-label={isOriginalPlaying ? L('暂停原音', 'မူရင်းအသံ ခဏရပ်ရန်') : L('听原音', 'မူရင်းအသံ နားထောင်ရန်')}
              >
                {isOriginalPlaying && <span className="tg-pinyin-listen-ripple" aria-hidden="true" />}
                <EarIcon />
              </button>
              <button
                type="button"
                className={`tg-pinyin-auto-near-ear ${autoPlay ? 'is-on' : ''}`}
                onClick={toggleAutoPlay}
                aria-pressed={autoPlay}
                aria-label={autoPlay ? L('停止逐个自动播放', 'အလိုအလျောက်ဖတ်ခြင်း ရပ်ရန်') : L('开始逐个自动播放', 'အလိုအလျောက် တစ်ခုချင်းဖတ်ရန်')}
              >
                {autoPlay ? <PauseIcon /> : <PlayIcon />}
                <span>{L('自动', 'အလို')}</span>
              </button>
            </div>

            <button
              type="button"
              className={`tg-pinyin-panel-action is-record ${recorderMode === 'recording' ? 'is-pausing' : ''} ${recordedURL && recorderMode !== 'recording' ? 'is-recorded' : ''}`}
              onClick={handlePrimaryAction}
              aria-label={primaryButtonLabel}
            >
              {recorderMode === 'recording'
                ? <PauseIcon />
                : recordedURL
                  ? (isRecordedPlaying ? <PauseIcon /> : <PlayIcon />)
                  : <MicIcon />}
              {recorderMode === 'recording' && <span className="tg-pinyin-record-pulse" aria-hidden="true" />}
            </button>

            <button
              type="button"
              className={`tg-pinyin-mini-chip ${recordedURL ? '' : 'is-disabled'}`}
              onClick={clearRecorded}
              aria-label={L('重新录音', 'အသံပြန်ဖမ်းရန်')}
              disabled={!recordedURL || recorderMode === 'recording'}
            >
              <RefreshIcon />
              <span>{L('重录', 'ပြန်ဖမ်း')}</span>
            </button>
          </div>

          <div className="tg-pinyin-bottom-meta-row">
            <span className="tg-pinyin-bottom-tip">{bottomTip}</span>
          </div>

          <div className="tg-pinyin-speed-slider-row" aria-label={L('语速选择', 'အသံမြန်နှုန်း ရွေးရန်')}>
            <span>{L('语速', 'အမြန်နှုန်း')}</span>
            <input
              type="range"
              min={MIN_SPEED}
              max={MAX_SPEED}
              step={0.05}
              value={speed}
              onChange={(event) => handleSpeedChange(Number(event.target.value))}
              style={{ ['--tg-pinyin-speed-progress' as any]: `${((speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)) * 100}%` }}
            />
            <b>{speed.toFixed(1)}x</b>
          </div>

          {error && <div className="tg-pinyin-error">{error}</div>}
        </section>
      )}
    </main>
  );
}

export function readDefaultPinyinGroup(): PinyinGroupKey {
  try {
    const raw = (localStorage.getItem(GROUP_STORAGE_KEY) || '').trim() as PinyinGroupKey;
    return raw && raw in PINYIN_GROUPS ? raw : 'initials';
  } catch (_) {
    return 'initials';
  }
}
