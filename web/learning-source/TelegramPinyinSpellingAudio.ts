type PinyinAudioManifestItem = {
  id: string;
  stem: string;
  syllable: string;
  tone: number;
  stream_url: string;
};

type PinyinAudioManifest = {
  ready?: boolean;
  total_items?: number;
  items?: PinyinAudioManifestItem[];
};

export type ResolvedSpellingAudio = {
  stem: string;
  syllable: string;
  tone: number;
  url?: string;
};

/** The v1 syllable library has no neutral-tone audio (tone 5).
 * Never assign an undefined URL to an Audio element. The caller finishes
 * with contextual whole-phrase TTS so light tones are pronounced naturally. */
export function playablePinyinSpellingAudio(items: ResolvedSpellingAudio[]): ResolvedSpellingAudio[] {
  return items.filter((item) => item.tone >= 1 && item.tone <= 4
    && typeof item.url === 'string' && /^https?:\/\//i.test(item.url));
}

type ManifestIndex = {
  byStem: Map<string, PinyinAudioManifestItem>;
  syllables: string[];
};

const MANIFEST_URLS = ['/audio/pinyin-spelling/manifest.json?v=11'];

const TONE_CHAR_MAP: Record<string, { base: string; tone: number }> = {
  ā: { base: 'a', tone: 1 }, á: { base: 'a', tone: 2 }, ǎ: { base: 'a', tone: 3 }, à: { base: 'a', tone: 4 },
  ē: { base: 'e', tone: 1 }, é: { base: 'e', tone: 2 }, ě: { base: 'e', tone: 3 }, è: { base: 'e', tone: 4 },
  ī: { base: 'i', tone: 1 }, í: { base: 'i', tone: 2 }, ǐ: { base: 'i', tone: 3 }, ì: { base: 'i', tone: 4 },
  ō: { base: 'o', tone: 1 }, ó: { base: 'o', tone: 2 }, ǒ: { base: 'o', tone: 3 }, ò: { base: 'o', tone: 4 },
  ū: { base: 'u', tone: 1 }, ú: { base: 'u', tone: 2 }, ǔ: { base: 'u', tone: 3 }, ù: { base: 'u', tone: 4 },
  ǖ: { base: 'v', tone: 1 }, ǘ: { base: 'v', tone: 2 }, ǚ: { base: 'v', tone: 3 }, ǜ: { base: 'v', tone: 4 },
};

let manifestIndexPromise: Promise<ManifestIndex> | null = null;

async function fetchManifest(): Promise<PinyinAudioManifest> {
  let lastError: unknown = null;
  for (const url of MANIFEST_URLS) {
    try {
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`拼读清单加载失败（${response.status}）`);
      return await response.json();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('拼读清单加载失败');
}

async function loadManifestIndex(): Promise<ManifestIndex> {
  if (!manifestIndexPromise) {
    manifestIndexPromise = fetchManifest().then((manifest) => {
      const byStem = new Map<string, PinyinAudioManifestItem>();
      const syllableSet = new Set<string>();
      for (const item of manifest.items || []) {
        const stem = String(item?.stem || item?.id || '').trim().toLowerCase();
        const syllable = String(item?.syllable || '').trim().toLowerCase();
        const tone = Number(item?.tone || 0);
        const streamURL = String(item?.stream_url || '').trim();
        if (!stem || !syllable || !tone || !streamURL) continue;
        const normalized = { ...item, stem, syllable, tone, stream_url: '/audio/pinyin-spelling/'+stem+'.wav' };
        byStem.set(stem, normalized);
        syllableSet.add(syllable);
      }
      if (byStem.size === 0) throw new Error('拼读清单为空');
      return {
        byStem,
        syllables: Array.from(syllableSet).sort((a, b) => b.length - a.length),
      };
    }).catch((error) => {
      manifestIndexPromise = null;
      throw error;
    });
  }
  return manifestIndexPromise;
}

export function prewarmPinyinSpellingManifest(): void {
  void loadManifestIndex().catch(() => undefined);
}

type NormalizedChunk = {
  plain: string;
  toneByIndex: number[];
};

function normalizeChunk(raw: string): NormalizedChunk {
  const lower = raw.toLowerCase().replace(/u:/g, 'v');
  const numericMatch = lower.match(/([1-5])$/);
  const numericTone = numericMatch ? Number(numericMatch[1]) : 0;
  const prepared = numericMatch ? lower.slice(0, -1) : lower;
  let plain = '';
  const toneByIndex: number[] = [];

  for (const char of prepared) {
    const marked = TONE_CHAR_MAP[char];
    if (marked) {
      plain += marked.base;
      toneByIndex.push(marked.tone);
      continue;
    }
    if (char === 'ü') {
      plain += 'v';
      toneByIndex.push(0);
      continue;
    }
    if (/[a-zv]/.test(char)) {
      plain += char;
      toneByIndex.push(0);
    }
  }

  if (numericTone > 0 && numericTone <= 5 && !toneByIndex.some((tone) => tone > 0)) {
    for (let index = 0; index < toneByIndex.length; index += 1) toneByIndex[index] = numericTone;
  }

  return { plain, toneByIndex };
}

type Segment = {
  syllable: string;
  tone: number;
};

type SegmentPlan = {
  segments: Segment[];
  score: number;
};

function segmentChunk(chunk: NormalizedChunk, index: ManifestIndex): Segment[] {
  const { plain, toneByIndex } = chunk;
  if (!plain) return [];

  const memo = new Map<number, SegmentPlan | null>();

  const solve = (offset: number): SegmentPlan | null => {
    if (offset === plain.length) return { segments: [], score: 0 };
    if (memo.has(offset)) return memo.get(offset) || null;

    let best: SegmentPlan | null = null;

    for (const syllable of index.syllables) {
      if (!plain.startsWith(syllable, offset)) continue;
      const end = offset + syllable.length;
      const marks = toneByIndex.slice(offset, end).filter((tone) => tone > 0);
      const distinctMarks = Array.from(new Set(marks));
      if (distinctMarks.length > 1) continue;

      const rest = solve(end);
      if (!rest) continue;

      const tone = distinctMarks[0] || 0;
      const exists = tone > 0 && index.byStem.has(`${syllable}${tone}`);
      // Prefer the longest complete syllable. Scoring by covered characters
      // avoids bad splits such as xu + e for xué / xue2.
      const localScore = exists
        ? syllable.length * 1000 - 25
        : tone > 0
          ? syllable.length * 100 - 50
          : syllable.length - 25;
      const score = rest.score + localScore;
      const candidate = {
        segments: [{ syllable, tone }, ...rest.segments],
        score,
      };
      if (!best || candidate.score > best.score) best = candidate;
    }

    memo.set(offset, best);
    return best;
  };

  return solve(0)?.segments || [];
}

function splitPinyinChunks(pinyin: string): string[] {
  return String(pinyin || '')
    .replace(/[’']/g, ' ')
    .replace(/([1-5])/g, '$1 ')
    .replace(/[-/|，,。.!！？?；;：:()（）\[\]{}]/g, ' ')
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Resolve the current word's *pinyin*, not the word ID, to the existing
 * 1338-file complete-syllable spelling library.
 *
 * Example: "nǚ" -> nv3.wav, "Běijīng" -> bei3.wav + jing1.wav.
 * The v1 library contains the four lexical tones only. Neutral/unmarked
 * syllables are kept as tone 5 so callers can synthesize a true light tone
 * instead of incorrectly substituting a tone-1 recording.
 */
export async function resolvePinyinSpellingAudio(pinyin: string): Promise<ResolvedSpellingAudio[]> {
  const clean = String(pinyin || '').trim();
  if (!clean) return [];

  const index = await loadManifestIndex();
  const result: ResolvedSpellingAudio[] = [];
  for (const rawChunk of splitPinyinChunks(clean)) {
    const segments = segmentChunk(normalizeChunk(rawChunk), index);
    for (const segment of segments) {
      const tone = segment.tone >= 1 && segment.tone <= 5 ? segment.tone : 5;
      const stem = `${segment.syllable}${tone}`;

      if (tone === 5) {
        result.push({
          stem,
          syllable: segment.syllable,
          tone: 5,
        });
        continue;
      }

      const item = index.byStem.get(stem);
      if (!item?.stream_url) continue;
      result.push({
        stem,
        syllable: item.syllable,
        tone: item.tone,
        url: item.stream_url,
      });
    }
  }

  return result;
}
