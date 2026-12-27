import React, { useEffect, useMemo, useRef, useState } from 'react';
import { uiText, useTelegramUILanguage } from './TelegramUILanguage';
import { speakChineseStrokeName, stopLearningSpeech, unlockLearningAudio } from './TelegramLearningContent';

type Props = {
  open: boolean;
  word: string;
  pinyin?: string;
  onClose: () => void;
};

type HanziWriterInstance = {
  hideCharacter?: (options?: any) => void;
  animateCharacter?: (options?: any) => void;
  animateStroke?: (strokeNumber: number, options?: any) => void;
};

declare global {
  interface Window {
    HanziWriter?: {
      create: (target: string | HTMLElement, character: string, options?: any) => HanziWriterInstance;
    };
    cnchar?: {
      stroke?: (text: string, ...args: string[]) => any;
    };
  }
}

let hanziWriterLoadPromise: Promise<void> | null = null;
let cncharOrderLoadPromise: Promise<void> | null = null;

function loadScriptOnce(src: string, marker: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-talkami-lib="${marker}"]`);
    if (existing) {
      if ((existing as any).dataset.loaded === '1') { resolve(); return; }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`${marker} load failed`)), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.talkamiLib = marker;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve();
    };
    script.onerror = () => reject(new Error(`${marker} load failed`));
    document.head.appendChild(script);
  });
}

function loadCncharOrder(): Promise<void> {
  if (window.cnchar?.stroke) return Promise.resolve();
  if (cncharOrderLoadPromise) return cncharOrderLoadPromise;
  cncharOrderLoadPromise = loadScriptOnce(
    'https://fastly.jsdelivr.net/npm/cnchar@3.2.6/cnchar.min.js',
    'cnchar',
  )
    .then(() => loadScriptOnce(
      'https://fastly.jsdelivr.net/npm/cnchar-order@3.2.6/cnchar.order.min.js',
      'cnchar-order',
    ))
    .catch((error) => {
      cncharOrderLoadPromise = null;
      throw error;
    });
  return cncharOrderLoadPromise;
}

/**
 * Warm the stroke libraries and the current character's drawing data while
 * the learner is browsing words. Loading must not block the vocabulary UI.
 */
const strokeDataCache = new Map<string, Promise<any>>();
function getStrokeCharacterData(character: string): Promise<any> {
  const current = strokeDataCache.get(character);
  if (current) return current;
  const request = fetch('https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/' +
    encodeURIComponent(character) + '.json', { cache: 'force-cache' })
    .then(response => {
      if (!response.ok) throw new Error('笔画数据 HTTP ' + response.status);
      return response.json();
    }).catch(error => { strokeDataCache.delete(character); throw error; });
  if (strokeDataCache.size >= 96) strokeDataCache.delete(strokeDataCache.keys().next().value as string);
  strokeDataCache.set(character, request);
  return request;
}
export async function prewarmHanziStroke(word = ''): Promise<void> {
  if (typeof document === 'undefined') return;
  const chars = Array.from(word).filter(isChinese).slice(0, 4);
  // Fetch drawing and voice-name dependencies in parallel before first click.
  await Promise.allSettled([
    loadHanziWriter('笔顺组件加载失败'),
    loadCncharOrder(),
    ...chars.map(char => getStrokeCharacterData(char)),
  ]);
}

const STROKE_NAME_ALIASES: Record<string, string> = {
  '徶': '撇',
  '納': '捺',
  '纳': '捺',
};

function canonicalStrokeName(value: string): string {
  const normalized = String(value || '').split('|')[0].replace(/\d+$/g, '').trim();
  return STROKE_NAME_ALIASES[normalized] || normalized;
}

function normalizeStrokeNames(value: any): string[] {
  const flatten = (input: any): string[] => {
    if (Array.isArray(input)) return input.flatMap(flatten);
    if (input && typeof input === 'object') {
      if (Array.isArray(input.names)) return input.names.flatMap(flatten);
      if (Array.isArray(input.name)) return input.name.flatMap(flatten);
      if (typeof input.name === 'string') return [input.name];
      return Object.values(input).flatMap(flatten);
    }
    if (typeof input !== 'string') return [];
    return input
      .split(/[\s,，、/]+/)
      .map((item) => canonicalStrokeName(item))
      .filter(Boolean);
  };
  return flatten(value).filter((name) => /[\u3400-\u9fff]/.test(name));
}

function readStrokeNames(character: string): string[] {
  try {
    const stroke = window.cnchar?.stroke;
    if (!stroke) return [];
    return normalizeStrokeNames(stroke(character, 'order', 'name'));
  } catch (_) {
    return [];
  }
}

async function speakStrokeName(name: string): Promise<boolean> {
  const canonical = canonicalStrokeName(String(name || '').replace(/\d+/g, ''));
  return canonical ? speakChineseStrokeName(canonical, 0.82) : false;
}

function isChinese(character: string): boolean {
  const codePoint = character.codePointAt(0) || 0;
  return (codePoint >= 0x3400 && codePoint <= 0x4dbf)
    || (codePoint >= 0x4e00 && codePoint <= 0x9fff)
    || (codePoint >= 0xf900 && codePoint <= 0xfaff)
    || (codePoint >= 0x20000 && codePoint <= 0x2ebef)
    || (codePoint >= 0x30000 && codePoint <= 0x323af);
}

function loadHanziWriter(errorMessage: string): Promise<void> {
  if (window.HanziWriter) return Promise.resolve();
  if (hanziWriterLoadPromise) return hanziWriterLoadPromise;

  hanziWriterLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-talkami-hanzi-writer="1"]');
    if (existing && window.HanziWriter) { resolve(); return; }
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(errorMessage)), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = new URL('learning/hanzi/hanzi-writer.min.js', document.baseURI).toString();
    script.async = true;
    script.dataset.talkamiHanziWriter = '1';
    script.onload = () => resolve();
    script.onerror = () => {
      hanziWriterLoadPromise = null;
      reject(new Error(errorMessage));
    };
    document.head.appendChild(script);
  });

  return hanziWriterLoadPromise;
}

function ReplayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 7v5h-5M18.2 12A6.5 6.5 0 1 1 16.4 7.4L20 10" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m7 7 10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function TelegramHanziStrokeModal({ open, word, pinyin, onClose }: Props) {
  const uiLanguage = useTelegramUILanguage();
  const L = (zh: string, my: string) => uiText(uiLanguage, zh, my);
  const characters = useMemo(
    () => Array.from(word || '').filter(isChinese),
    [word],
  );
  const writers = useRef<HanziWriterInstance[]>([]);
  const strokeNames = useRef<string[][]>([]);
  const sequenceToken = useRef(0);
  const [readyCount, setReadyCount] = useState(0);
  const [activeStrokeLabel, setActiveStrokeLabel] = useState('');
  const [error, setError] = useState('');

  const animateStroke = (writer: HanziWriterInstance, strokeIndex: number): Promise<void> => new Promise((resolve) => {
    if (!writer.animateStroke) { resolve(); return; }
    try {
      writer.animateStroke(strokeIndex, { onComplete: () => resolve() });
    } catch (_) {
      resolve();
    }
  });

  const playCharacter = async (index: number) => {
    const writer = writers.current[index];
    if (!writer) return;
    sequenceToken.current += 1;
    stopLearningSpeech();
    unlockLearningAudio();
    const token = sequenceToken.current;
    try { writer.hideCharacter?.({ duration: 0 }); } catch (_) { /* noop */ }

    const names = strokeNames.current[index] || [];
    if (!names.length || !writer.animateStroke) {
      setActiveStrokeLabel('');
      try { writer.animateCharacter?.(); } catch (_) { /* noop */ }
      return;
    }

    for (let strokeIndex = 0; strokeIndex < names.length; strokeIndex += 1) {
      if (token !== sequenceToken.current) return;
      const name = names[strokeIndex];
      setActiveStrokeLabel(`${characters[index]} · ${strokeIndex + 1}/${names.length} · ${name}`);
      const spoken = speakStrokeName(name);
      await animateStroke(writer, strokeIndex);
      await spoken;
      await new Promise((resolve) => window.setTimeout(resolve, 260));
    }
    if (token === sequenceToken.current) setActiveStrokeLabel('');
  };

  const playSequence = (start = 0, fromUser = false) => {
    sequenceToken.current += 1;
    stopLearningSpeech();
    if (fromUser) unlockLearningAudio();
    const token = sequenceToken.current;

    const next = async (index: number) => {
      if (token !== sequenceToken.current || index >= writers.current.length) {
        if (token === sequenceToken.current) setActiveStrokeLabel('');
        return;
      }
      const writer = writers.current[index];
      if (!writer) {
        window.setTimeout(() => { void next(index + 1); }, 80);
        return;
      }

      try { writer.hideCharacter?.({ duration: 0 }); } catch (_) { /* noop */ }
      const names = strokeNames.current[index] || [];

      if (names.length && writer.animateStroke) {
        for (let strokeIndex = 0; strokeIndex < names.length; strokeIndex += 1) {
          if (token !== sequenceToken.current) return;
          const name = names[strokeIndex];
          setActiveStrokeLabel(`${characters[index]} · ${strokeIndex + 1}/${names.length} · ${name}`);
          const spoken = speakStrokeName(name);
          await animateStroke(writer, strokeIndex);
          await spoken;
          await new Promise((resolve) => window.setTimeout(resolve, 260));
        }
        if (token === sequenceToken.current) window.setTimeout(() => { void next(index + 1); }, 120);
        return;
      }

      setActiveStrokeLabel('');
      try {
        writer.animateCharacter?.({
          onComplete: () => {
            if (token === sequenceToken.current) window.setTimeout(() => { void next(index + 1); }, 120);
          },
        });
      } catch (_) {
        window.setTimeout(() => { void next(index + 1); }, 120);
      }
    };

    void next(Math.max(0, start));
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    sequenceToken.current += 1;
    writers.current = [];
    strokeNames.current = [];
    setReadyCount(0);
    setActiveStrokeLabel('');
    setError('');

    const strokeNamesReady = loadCncharOrder()
      .then(() => {
        if (!cancelled) strokeNames.current = characters.map(readStrokeNames);
      })
      .catch(() => {
        if (!cancelled) strokeNames.current = [];
      });

    loadHanziWriter(L('笔顺组件加载失败', 'ရေးစဉ်စနစ် ဖွင့်မရပါ'))
      .then(() => {
        if (cancelled || !window.HanziWriter || characters.length === 0) return;
        const loaded = new Array(characters.length).fill(false);

        characters.forEach((character, index) => {
          const target = document.getElementById(`tg-hanzi-stroke-target-${index}`);
          if (!target) return;
          const rect = target.getBoundingClientRect();
          const size = Math.max(88, Math.min(188, Math.floor(Math.min(rect.width || 140, rect.height || 140))));

          writers.current[index] = window.HanziWriter!.create(target, character, {
            width: size,
            height: size,
            padding: Math.max(10, Math.round(size * 0.13)),
            showOutline: true,
            showCharacter: false,
            strokeColor: '#4f565f',
            outlineColor: '#d8ddd9',
            radicalColor: '#6d8f7e',
            strokeAnimationSpeed: 0.72,
            delayBetweenStrokes: 320,
            charDataLoader: (char: string, onComplete: (data: any) => void, onError: (error?: any) => void) => {
              getStrokeCharacterData(char).then(onComplete).catch(onError);
            },
            onLoadCharDataSuccess: () => {
              if (cancelled || loaded[index]) return;
              loaded[index] = true;
              setReadyCount((value) => value + 1);
              if (loaded.every(Boolean)) {
                // cnchar stroke names and HanziWriter data load independently.
                // Wait for both before autoplay so every drawn stroke has the
                // matching spoken name instead of racing into a silent replay.
                void strokeNamesReady.finally(() => {
                  window.setTimeout(() => {
                    if (!cancelled) playSequence(0);
                  }, 120);
                });
              }
            },
            onLoadCharDataError: () => {
              if (!cancelled) setError(L('部分汉字笔顺数据暂时无法加载', 'တချို့တရုတ်စာလုံးများ၏ ရေးစဉ်ဒေတာကို ယာယီဖွင့်မရပါ'));
            },
          });
        });
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || L('笔顺组件加载失败', 'ရေးစဉ်စနစ် ဖွင့်မရပါ'));
      });

    return () => {
      cancelled = true;
      sequenceToken.current += 1;
      stopLearningSpeech();
      writers.current = [];
      strokeNames.current = [];
      setActiveStrokeLabel('');
    };
  }, [open, word, characters.join('')]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="tg-word-stroke-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${word} ${L('笔顺', 'ရေးစဉ်')}`}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="tg-word-stroke-modal">
        <header className="tg-word-stroke-header">
          <button type="button" onClick={() => playSequence(0, true)} aria-label={L('重播全部笔顺', 'ရေးစဉ်အားလုံး ပြန်ဖွင့်ရန်')}>
            <ReplayIcon />
          </button>
          <div>
            <strong>{word}</strong>
            {pinyin && <span>{pinyin}</span>}
          </div>
          <button type="button" onClick={onClose} aria-label={L('关闭笔顺', 'ရေးစဉ် ပိတ်ရန်')}>
            <CloseIcon />
          </button>
        </header>

        <div className={`tg-word-stroke-grid count-${Math.min(4, Math.max(1, characters.length))}`}>
          {(characters.length > 0 ? characters : ['你']).map((character, index) => (
            <button
              key={`${character}-${index}`}
              type="button"
              className="tg-word-stroke-character"
              onClick={() => {
                void playCharacter(index);
              }}
              aria-label={uiLanguage === 'zh' ? `逐笔重播${character}并朗读笔画名称` : `${character} ကို တစ်ချက်ချင်း ရေးပြီး stroke အမည်ဖတ်ရန်`}
            >
              <i className="tg-word-stroke-grid-lines" aria-hidden="true" />
              <span id={`tg-hanzi-stroke-target-${index}`} />
              {readyCount <= index && !error && <em>{L('加载中…', 'ဖွင့်နေသည်…')}</em>}
            </button>
          ))}
        </div>

        <footer>
          <span>{activeStrokeLabel || L('逐笔播放时会朗读：横、竖、撇、捺、横折等笔画名称', 'တစ်ချက်ချင်းရေးသည့်အခါ 横、竖、撇、捺、横折 စသည့် stroke အမည်များကို အသံဖတ်မည်')}</span>
          {error && <b>{error}</b>}
        </footer>
      </section>
    </div>
  );
}
