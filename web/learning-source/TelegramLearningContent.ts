import { DEFAULT_AI_TEACHER_TTS_VOICE, DEFAULT_CHINESE_TTS_VOICE, loadTTSConfig, ttsAuthHeaders } from './TelegramTTSConfig';
import { loadPhraseReadingVoices } from './TelegramPhraseReadingPreferences';
import { addTelegramDiagnostic } from './TelegramDiagnostics';
import { readTelegramUILanguage, uiText } from './TelegramUILanguage';
import { loadR2WordPackWords, r2WordPackRequiresDownload } from './TelegramR2WordPacks';
import { resolveSpoken5000RecordedText } from './TelegramSpoken5000Audio';
const DEFAULT_RELEASE_BASE = 'https://github.com/hurt56631-ui/talkami-learning-content/releases/latest/download/';
const RAW_FALLBACK_BASES = [
  // Remote content remains a fallback for packs not bundled with the Mini App.
  'https://raw.githubusercontent.com/hurt56631-ui/talkami-learning-content/main/',
  'https://cdn.jsdelivr.net/gh/hurt56631-ui/talkami-learning-content@main/',
];

const LOCAL_WORD_CATALOG = 'learning/words/catalog.json';
const LOCAL_HSK_PHONETICS = 'learning/words/hsk30_phonetics_v1.json';
const LOCAL_HSK_REVIEWED = 'learning/words/hsk30_reviewed_words_v2.json?v=20261216-2';
const REVIEWED_HSK_VERSION = '20261216-2';
const LOCAL_HSK_EXAMPLES = 'learning/words/hsk30_reviewed_examples_v1.json?v=' + REVIEWED_HSK_VERSION;
const LOCAL_SPEAKING_CATALOG = 'learning/speaking/catalog.json';
const LOCAL_SPEAKING_PACKS: Record<string, string> = {
  course01_1_greetings: 'learning/speaking/packs/course01_1_greetings_v1.json',
  course01_2_recent: 'learning/speaking/packs/course01_2_recent_v1.json',
  course01_3_smalltalk: 'learning/speaking/packs/course01_3_smalltalk_v1.json',
  course01_4_care: 'learning/speaking/packs/course01_4_care_v1.json',
  course01_5_longtime: 'learning/speaking/packs/course01_5_longtime_v1.json',
  course01_6_goodbye: 'learning/speaking/packs/course01_6_goodbye_v1.json',
  speak_daily: 'learning/speaking/packs/speak_daily_v1.json',
  speak_remote_demo: 'learning/speaking/packs/speak_directions_v2.json',
  speak_hotel: 'learning/speaking/packs/speak_hotel_v1.json',
  speak_restaurant: 'learning/speaking/packs/speak_restaurant_v1.json',
  speak_shopping: 'learning/speaking/packs/speak_shopping_v1.json',
  speak_emergency: 'learning/speaking/packs/speak_emergency_v1.json',
};
const LOCAL_WORD_PACKS: Record<string, string> = {
  hsk1: 'learning/words/hsk1_3_0.json',
  hsk2: 'learning/words/hsk2_3_0.json',
  hsk3: 'learning/words/hsk3_3_0.json',
  hsk4: 'learning/words/hsk4_3_0.json',
};

export const LEARNING_CONTENT_BASE = (() => {
  const configured = (process.env.REACT_APP_LEARNING_CONTENT_BASE_URL || '').trim();
  const value = configured || DEFAULT_RELEASE_BASE;
  return value.endsWith('/') ? value : `${value}/`;
})();

export const LEARNING_TTS_ENDPOINT = (
  process.env.REACT_APP_LEARNING_TTS_ENDPOINT || 'https://libretts.is-an.org/api/tts'
).trim();

export const LEARNING_OMNI_VOICE = DEFAULT_CHINESE_TTS_VOICE;
export const LEARNING_CHILD_VOICE = DEFAULT_CHINESE_TTS_VOICE;
export const LEARNING_STROKE_VOICE = DEFAULT_CHINESE_TTS_VOICE;
export const LEARNING_OMNI_PARAMETERS = {
  temperature: 0.3,
  top_p: 0.3,
  top_k: 1,
  cfg_scale: 1.0,
} as const;

export type LearningCatalogNode = {
  id: string;
  title?: string;
  title_my?: string;
  subtitle?: string;
  subtitle_my?: string;
  badge?: string;
  preview?: string;
  target?: string;
  level?: string;
  data_url?: string;
  source_data?: string;
  item_count?: number;
  children?: LearningCatalogNode[];
};

export type LearningCatalog = {
  type?: string;
  version?: number;
  updated_at?: string;
  title?: string;
  title_my?: string;
  subtitle?: string;
  subtitle_my?: string;
  items?: LearningCatalogNode[];
};

export type WordExample = {
  id?: string;
  hanzi?: string;
  pinyin?: string;
  burmese?: string;
  english?: string;
};

export type WordBreakdownItem = {
  text: string;
  pinyin?: string;
  burmese?: string;
};

export type LearningWord = {
  id: string | number;
  hanzi: string;
  pinyin?: string;
  tts_pinyin?: string;
  burmese?: string;
  english?: string;
  definition?: string;
  phonetic_my?: string;
  part_of_speech?: string;
  usage_scene_my?: string;
  memory_tip?: string;
  notes_my?: string;
  breakdown?: WordBreakdownItem[];
  collocations?: string[];
  collocations_pinyin?: string[];
  collocations_my?: string[];
  collocation_ids?: Record<string, string>;
  synonyms?: string[];
  antonyms?: string[];
  examples?: WordExample[];
  level?: string;
  // Optional scene labels on the practical 16-category dictionary.
  category_id?: string;
  category?: string;
  subcategory_id?: string;
  subcategory?: string;
};

export type SpeakingPhraseVariant = {
  text: string;
  meaning_zh?: string;
  meaning_my?: string;
  phonetic_zh?: string;
  pinyin?: string;
  for?: string;
};

export type SpeakingPhrase = {
  id: string;
  text: string;
  pinyin?: string;
  tts_pinyin?: string;
  meaning_my?: string;
  meaning_zh?: string;
  meaning_en?: string;
  phonetic_zh?: string;
  study_language?: 'my' | 'zh';
  replies?: SpeakingPhraseVariant[];
  alternatives?: SpeakingPhraseVariant[];
  speaker_variants?: SpeakingPhraseVariant[];
  scene?: string;
  scene_my?: string;
};

export type SpeakingPack = {
  pack_id?: string;
  title?: string;
  title_my?: string;
  subtitle?: string;
  subtitle_my?: string;
  version?: number;
  phrases?: SpeakingPhrase[];
};

export type LearningPattern = {
  id: string;
  number?: string;
  title: string;
  title_my?: string;
  formula: string;
  introduction?: string;
  introduction_my?: string;
  example?: string;
  example_my?: string;
  teaching_type?: string;
  difficulty?: string;
  target?: string;
};

export type LearningPatternPack = {
  type?: string;
  category_id?: string;
  title?: string;
  title_my?: string;
  subtitle?: string;
  subtitle_my?: string;
  version?: number;
  item_count?: number;
  items?: LearningPattern[];
};


type RawWordRecord = Record<string, any>;
type RawWordPack = RawWordRecord[] | { items?: RawWordRecord[]; categoryId?: string; pack_id?: string };
type RawSpeakingPack = SpeakingPack & { items?: SpeakingPhrase[] };

const CATALOG_TITLE_MY: Record<string, string> = {
  hsk1_3_0: 'HSK 1',
  hsk2_3_0: 'HSK 2',
  hsk3_3_0: 'HSK 3',
  hsk4_3_0: 'HSK 4',
  hsk4_upper_3_0: 'HSK 4 · အတွဲ (၁)',
  hsk4_lower_3_0: 'HSK 4 · အတွဲ (၂)',
  work_words: 'အလုပ်နှင့် ရုံး',
  speaking_basic: 'အခြေခံ စကားပြောဆက်သွယ်မှု',
  speak_daily: 'နေ့စဉ် စကားပြော',
  speaking_travel: 'ခရီးသွား စကားပြော',
  speak_remote_demo: 'လမ်းမေးခြင်းနှင့် လမ်းညွှန်ခြင်း',
  speak_hotel: 'ဟိုတယ် တည်းခိုခြင်း',
  speaking_life: 'နေ့စဉ်ဘဝ ဝန်ဆောင်မှု',
  speak_restaurant: 'စားသောက်ဆိုင်တွင် မှာယူခြင်း',
  speak_shopping: 'စျေးဝယ်ခြင်းနှင့် ငွေပေးချေခြင်း',
  speak_emergency: 'အရေးပေါ် အကူအညီတောင်းခြင်း',
};

const CATALOG_SUBTITLE_MY: Record<string, string> = {
  hsk1_3_0: 'HSK 3.0 အဆင့် ၁ · စကားလုံး ၃၀၀',
  hsk2_3_0: 'HSK 3.0 အဆင့် ၂ · စကားလုံး ၂၀၀',
  hsk3_3_0: 'HSK 3.0 အဆင့် ၃ · စကားလုံး ၅၀၀',
  hsk4_3_0: 'HSK 3.0 အဆင့် ၄ · စကားလုံး ၁၀၀၀',
  hsk4_upper_3_0: 'HSK 4 · အတွဲ (၁) · စကားလုံး ၅၀၀',
  hsk4_lower_3_0: 'HSK 4 · အတွဲ (၂) · စကားလုံး ၅၀၀',
  work_words: 'အလုပ်ခွင်နှင့် ရုံးတွင် အသုံးများသော စကားလုံးများ',
  speaking_basic: 'နှုတ်ဆက်ခြင်း၊ မိတ်ဆက်ခြင်းနှင့် အခြေခံစကားပြော',
  speak_daily: 'နေ့စဉ်သုံး စကားပြောဝါကျတို 15 ကြောင်း',
  speaking_travel: 'လမ်းမေးခြင်း၊ သယ်ယူပို့ဆောင်ရေးနှင့် ဟိုတယ်သုံး စကားပြော',
  speak_remote_demo: 'လမ်းမေးခြင်းနှင့် လမ်းညွှန်ခြင်းဆိုင်ရာ ဝါကျတို 20 ကြောင်း',
  speak_hotel: 'ဟိုတယ်ကြိုတင်ဘွတ်ကင်နှင့် အခန်းဆိုင်ရာ ဝါကျတို 12 ကြောင်း',
  speaking_life: 'စားသောက်ခြင်း၊ စျေးဝယ်ခြင်းနှင့် အရေးပေါ်အကူအညီ',
  speak_restaurant: 'စားသောက်ဆိုင်မှာယူခြင်းနှင့် ငွေရှင်းခြင်းဆိုင်ရာ ဝါကျတို 12 ကြောင်း',
  speak_shopping: 'စျေးနှုန်းမေးခြင်းနှင့် ငွေပေးချေခြင်းဆိုင်ရာ ဝါကျတို 12 ကြောင်း',
  speak_emergency: 'ရဲနှင့် ဆေးဘက်ဆိုင်ရာ အရေးပေါ်အကူအညီ ဝါကျတို 10 ကြောင်း',
};

export function localizedLearningCatalogTitle(node: LearningCatalogNode, language: 'my' | 'zh'): string {
  if (language === 'zh') return node.title || node.title_my || node.id;
  return node.title_my || CATALOG_TITLE_MY[node.id] || node.title || node.id;
}

export function localizedLearningCatalogSubtitle(
  node: LearningCatalogNode,
  language: 'my' | 'zh',
  fallbackZh = '',
  fallbackMy = '',
): string {
  if (language === 'zh') return node.subtitle || node.subtitle_my || node.preview || fallbackZh;
  return node.subtitle_my || CATALOG_SUBTITLE_MY[node.id] || fallbackMy || node.subtitle || node.preview || fallbackZh;
}

function normalizeWordBreakdown(value: any): WordBreakdownItem[] {
  if (!Array.isArray(value)) return [];
  const result: WordBreakdownItem[] = [];
  for (const item of value) {
    const text = typeof item === 'string'
      ? String(item).trim()
      : String(item?.text || item?.hanzi || item?.word || '').trim();
    if (!text) continue;
    result.push({
      text,
      pinyin: typeof item === 'string' ? '' : String(item?.pinyin_override || item?.pinyin || '').trim(),
      burmese: typeof item === 'string'
        ? ''
        : String(item?.burmese || item?.meaning_my || item?.translation_my || item?.my || '').trim(),
    });
  }
  return result;
}

function normalizeStringArray(value: any): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const raw = typeof item === 'string'
      ? item
      : String(item?.text || item?.word || item?.hanzi || item?.label || '').trim();
    const clean = String(raw || '').trim();
    if (clean && !result.includes(clean)) result.push(clean);
  }
  return result;
}

function normalizeCollocations(value: any, myValue?: any): { zh: string[]; my: string[] } {
  if (!Array.isArray(value)) return { zh: [], my: [] };
  const zh: string[] = [];
  const my: string[] = [];
  const explicitMy = Array.isArray(myValue) ? myValue : [];

  value.forEach((item, index) => {
    const text = typeof item === 'string'
      ? String(item).trim()
      : String(item?.text || item?.word || item?.hanzi || item?.label || '').trim();
    if (!text || zh.includes(text)) return;

    const myText = typeof item === 'string'
      ? String(explicitMy[index] || '').trim()
      : String(
          item?.burmese ||
          item?.meaning_my ||
          item?.translation_my ||
          item?.my ||
          explicitMy[index] ||
          '',
        ).trim();

    zh.push(text);
    my.push(myText);
  });

  return { zh, my };
}

function pushExample(
  target: WordExample[],
  hanzi: any,
  pinyin?: any,
  burmese?: any,
  english?: any,
  id?: any,
) {
  const text = String(hanzi || '').trim();
  if (!text || target.some((item) => item.hanzi === text)) return;
  target.push({
    ...(id ? { id: String(id).trim() } : {}),
    hanzi: text,
    pinyin: String(pinyin || '').trim(),
    burmese: String(burmese || '').trim(),
    english: String(english || '').trim(),
  });
}

function joinURL(base: string, path: string): string {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, '')}`;
}

function learningContentText(zh: string, my: string): string {
  return uiText(readTelegramUILanguage(), zh, my);
}

async function fetchJSONURL<T>(url: string, cache: RequestCache = 'no-store'): Promise<T> {
  const response = await fetch(url, { cache });
  if (!response.ok) throw new Error(`${learningContentText('学习数据加载失败', 'လေ့လာမှုဒေတာ ဖွင့်မရပါ')}（${response.status}）`);
  return response.json();
}

export function localLearningAssetURL(path: string): string {
  if (typeof document === 'undefined') return path;
  const name = path.replace(/^\/+/, '');
  // Deep routes such as /learn/spoken/60/zone/01 must not turn the learning
  // JSON URL into /learn/spoken/60/zone/learning/words/catalog.json.
  if (/^https?:$/.test(window.location.protocol)) {
    return new URL('/' + name, window.location.origin).toString();
  }
  // Preserve the existing file:// behavior for Electron/Tauri builds.
  return new URL(name, document.baseURI).toString();
}

const localJSONRequests = new Map<string, Promise<unknown>>();

async function fetchLocalJSON<T>(path: string): Promise<T> {
  const url = localLearningAssetURL(path);
  let pending = localJSONRequests.get(url);
  if (!pending) {
    pending = fetchJSONURL<T>(url, 'default').catch((error) => {
      localJSONRequests.delete(url);
      throw error;
    });
    localJSONRequests.set(url, pending);
  }
  return pending as Promise<T>;
}

async function fetchReleaseJSON<T>(assetName: string): Promise<T> {
  return fetchJSONURL<T>(joinURL(LEARNING_CONTENT_BASE, assetName));
}

async function fetchRawJSON<T>(path: string): Promise<T> {
  let lastError: unknown = null;
  for (const base of RAW_FALLBACK_BASES) {
    try {
      return await fetchJSONURL<T>(joinURL(base, path));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error(learningContentText('学习数据加载失败', 'လေ့လာမှုဒေတာ ဖွင့်မရပါ'));
}

function normalizeWordRecord(raw: RawWordRecord, index: number): LearningWord | null {
  const hanzi = String(raw?.hanzi || raw?.word || '').trim();
  if (!hanzi) return null;

  const examples: WordExample[] = [];
  if (Array.isArray(raw.examples)) {
    for (const item of raw.examples) {
      if (!item) continue;
      pushExample(
        examples,
        item.hanzi || item.text || item.example,
        item.pinyin_override || item.pinyin,
        item.burmese || item.meaning_my || item.example_my,
        item.english || item.meaning_en || item.example_en,
        item.id,
      );
    }
  }

  pushExample(
    examples,
    raw.example,
    raw.example_pinyin_override || raw.example_pinyin,
    raw.example_my,
    raw.example_en,
  );
  pushExample(
    examples,
    raw.example2 || raw.example_2,
    raw.example2_pinyin_override || raw.example_2_pinyin_override || raw.example2_pinyin || raw.example_2_pinyin,
    raw.example2_my || raw.example_2_my,
    raw.example2_en || raw.example_2_en,
  );

  const pinyin = String(raw.pinyin_override || raw.pinyin || '').trim();
  const collocationData = normalizeCollocations(raw.collocations, raw.collocations_my || raw.collocationsMy);
  return {
    id: raw.id ?? index + 1,
    hanzi,
    pinyin,
    tts_pinyin: String(raw.tts_pinyin_override || raw.tts_pinyin || pinyin).trim(),
    burmese: String(raw.burmese || raw.meaning_my || raw.translation_my || raw.translations?.my || '').trim(),
    english: String(raw.english || raw.meaning_en || raw.translations?.en || '').trim(),
    definition: String(raw.definition_zh || raw.meaning_zh || raw.gloss_zh || raw.definition || raw.meaning_en || raw.english || raw.translations?.en || '').trim(),
    phonetic_my: String(raw.phonetic_my || raw.phoneticMy || raw.homophone || raw.xieyin || raw.alias || '').trim(),
    part_of_speech: String(raw.part_of_speech || raw.part_of_speech_my || '').trim(),
    usage_scene_my: String(raw.usage_scene_my || raw.usage_scene || '').trim(),
    memory_tip: String(raw.memory_tip_my || raw.memory_tip?.my || raw.memory_tip_zh || raw.memory_tip?.zh || '').trim(),
    notes_my: String(raw.notes_my || raw.notes || '').trim(),
    breakdown: normalizeWordBreakdown(raw.breakdown || raw.word_breakdown || raw.components),
    collocations: collocationData.zh,
    collocations_pinyin: Array.isArray(raw.collocations_pinyin)
      ? raw.collocations_pinyin.map((v: unknown) => String(v || '').trim()) : [],
    collocations_my: collocationData.my,
    collocation_ids: raw.collocation_ids && typeof raw.collocation_ids === 'object' && !Array.isArray(raw.collocation_ids)
      ? raw.collocation_ids : {},
    synonyms: normalizeStringArray(raw.synonyms),
    antonyms: normalizeStringArray(raw.antonyms),
    examples,
    level: String(raw.level || '').trim(),
    category_id: String(raw.category_id || '').trim(),
    category: String(raw.category || '').trim(),
    subcategory_id: String(raw.subcategory_id || '').trim(),
    subcategory: String(raw.subcategory || '').trim(),
  };
}

function normalizeWordPack(raw: RawWordPack): LearningWord[] {
  const records = Array.isArray(raw) ? raw : (Array.isArray(raw?.items) ? raw.items : []);
  return records
    .map((item, index) => normalizeWordRecord(item, index))
    .filter((item): item is LearningWord => Boolean(item));
}

type HSKPhoneticsOverlay = {
  schema: number;
  levels: Record<string, Record<string, string>>;
};

// The Mini App bundles the source HSK 3.0 pronunciations separately from the
// large recorded-audio-era JSON. The same ID is used across both payloads.
// HSK 1 already has its pronunciation locally. Collocations were removed from
// the canonical 2026-11-06 HSK source, but legacy JSON/MP3 installation retains
// those fields, so hide them at the reader boundary without deleting audio IDs.
type ReviewedHSKWord = { hanzi: string; pinyin: string; burmese: string; phonetic_my: string };
type ReviewedHSKOverlay = { schema: number; levels: Record<string, Record<string, ReviewedHSKWord>> };
type ReviewedHSKExamples = { schema: number; levels: Record<string, Record<string, WordExample[]>> };
let reviewedHSKRequest: Promise<ReviewedHSKOverlay> | undefined;
function loadReviewedHSKOverlay(): Promise<ReviewedHSKOverlay> {
  if (!reviewedHSKRequest) {
    reviewedHSKRequest = fetchLocalJSON<ReviewedHSKOverlay>(LOCAL_HSK_REVIEWED)
      .catch(error => { reviewedHSKRequest = undefined; throw error; });
  }
  return reviewedHSKRequest;
}

async function applyHSKWordUpdates(
  node: LearningCatalogNode, words: LearningWord[], authoritativeText = false,
): Promise<LearningWord[]> {
  const match = /^hsk([1-4])(?:_(?:upper|lower))?_3_0$/.exec(String(node.id || ''));
  if (!match) return words;
  if (node.id === 'hsk4_upper_3_0') words = words.filter(w => Number(w.id) >= 1001 && Number(w.id) <= 1500);
  if (node.id === 'hsk4_lower_3_0') words = words.filter(w => Number(w.id) >= 1501 && Number(w.id) <= 2000);
  let phonetics: Record<string, string> = {};
  if (match[1] !== '1' && words.some(word => !word.phonetic_my)) {
    try {
      const overlay = await fetchLocalJSON<HSKPhoneticsOverlay>(LOCAL_HSK_PHONETICS + '?v=20261213-1');
      phonetics = overlay?.levels?.['hsk' + match[1]] || {};
    } catch (_) {
      // Old builds lacking the overlay may still receive source phonetics.
    }
  }
  // When the bundled full deck cannot load, old downloaded audio packs may
  // carry stale translations. Match (ID, Hanzi, pinyin), never Hanzi alone.
  let reviewed: Record<string, ReviewedHSKWord> = {};
  let reviewedExamples: Record<string, WordExample[]> = {};
  if (!authoritativeText) {
    try { reviewed = (await loadReviewedHSKOverlay()).levels['hsk' + match[1]] || {}; }
    catch (_) { /* Offline installs without the new overlay retain their original data. */ }
    try { reviewedExamples = (await fetchLocalJSON<ReviewedHSKExamples>(LOCAL_HSK_EXAMPLES)).levels['hsk' + match[1]] || {}; }
    catch (_) { /* Keep installed text if neither reviewed source is cached. */ }
  }
  return words.map((word) => {
    const candidate = reviewed[String(word.id)];
    const current = candidate && candidate.hanzi === word.hanzi && candidate.pinyin === word.pinyin ? candidate : undefined;
    const latest = current ? reviewedExamples[String(word.id)] : undefined;
    const examples = latest?.length === 2 && latest.every((e, i) => e.id === String(word.id) + '_ex0' + (i+1) && e.hanzi && e.pinyin && e.burmese) ? latest : word.examples;
    return ({
    ...word,
    examples,
    burmese: current?.burmese || word.burmese,
    phonetic_my: current?.phonetic_my || word.phonetic_my || phonetics[String(word.id)] || '',
    collocations: [],
    collocations_pinyin: [],
    collocations_my: [],
    collocation_ids: {},
    });
  });
}

const enrichedWordPackRequests = new Map<string, Promise<LearningWord[]>>();

export function mergeWordLists(
  primary: LearningWord[],
  supplemental: LearningWord[],
  preferSupplementalPartOfSpeech = false,
): LearningWord[] {
  if (supplemental.length === 0) return primary;

  // Same Hanzi can mean different things (对, 花) or even have different
  // readings (只, 长). Do not merge distinct definitions by Hanzi alone.
  const supplementalByIdAndHanzi = new Map(
    supplemental.map((item) => [`${String(item.id)}::${item.hanzi}`, item] as const),
  );
  const primaryHanziCounts = new Map<string, number>();
  const supplementalByHanzi = new Map<string, LearningWord[]>();
  primary.forEach((item) => {
    primaryHanziCounts.set(item.hanzi, (primaryHanziCounts.get(item.hanzi) || 0) + 1);
  });
  supplemental.forEach((item) => {
    const matches = supplementalByHanzi.get(item.hanzi) || [];
    matches.push(item);
    supplementalByHanzi.set(item.hanzi, matches);
  });

  return primary.map((item) => {
    const matchedById = supplementalByIdAndHanzi.get(`${String(item.id)}::${item.hanzi}`);
    const sameHanzi = supplementalByHanzi.get(item.hanzi) || [];
    const extra = matchedById
      || (primaryHanziCounts.get(item.hanzi) === 1 && sameHanzi.length === 1 ? sameHanzi[0] : undefined);
    if (!extra) return item;

    const examples: WordExample[] = [];
    for (const example of [...(item.examples || []), ...(extra.examples || [])]) {
      const hanzi = String(example?.hanzi || '').trim();
      if (!hanzi || examples.some((candidate) => candidate.hanzi === hanzi)) continue;
      examples.push(example);
    }

    return {
      ...item,
      pinyin: item.pinyin || extra.pinyin,
      tts_pinyin: item.tts_pinyin || extra.tts_pinyin,
      burmese: item.burmese || extra.burmese,
      english: item.english || extra.english,
      definition: item.definition || extra.definition,
      phonetic_my: item.phonetic_my || extra.phonetic_my,
      part_of_speech: preferSupplementalPartOfSpeech
        ? (extra.part_of_speech || item.part_of_speech)
        : (item.part_of_speech || extra.part_of_speech),
      usage_scene_my: item.usage_scene_my || extra.usage_scene_my,
      memory_tip: item.memory_tip || extra.memory_tip,
      notes_my: item.notes_my || extra.notes_my,
      breakdown: (item.breakdown?.length ? item.breakdown : extra.breakdown) || [],
      collocations: (item.collocations?.length ? item.collocations : extra.collocations) || [],
      collocations_pinyin: (item.collocations_pinyin?.some(Boolean) ? item.collocations_pinyin : extra.collocations_pinyin) || [],
      collocations_my: (item.collocations_my?.some(Boolean) ? item.collocations_my : extra.collocations_my) || [],
      collocation_ids: Object.keys(item.collocation_ids || {}).length ? item.collocation_ids : extra.collocation_ids,
      synonyms: (item.synonyms?.length ? item.synonyms : extra.synonyms) || [],
      antonyms: (item.antonyms?.length ? item.antonyms : extra.antonyms) || [],
      level: item.level || extra.level,
      examples,
    };
  });
}

function normalizeSpeakingPack(raw: RawSpeakingPack): SpeakingPack {
  const phrases = Array.isArray(raw?.phrases) ? raw.phrases : (Array.isArray(raw?.items) ? raw.items : []);
  return { ...raw, phrases: phrases.filter(Boolean).map((phrase) => ({
    ...phrase,
    pinyin: String((phrase as SpeakingPhrase & { pinyin_override?: string }).pinyin_override || phrase.pinyin || '').trim(),
  })) };
}

/** Older cached catalogs still expose one HSK4 tile. Split it client-side too,
 * so an outdated Service Worker/GitHub fallback cannot re-enable a 70 MB install.
 */
export function splitLegacyHSK4Catalog(catalog: LearningCatalog): LearningCatalog {
  const items = catalog.items;
  if (!Array.isArray(items) || items.some(node => node.id === 'hsk4_upper_3_0')) return catalog;
  const legacyIndex = items.findIndex(node => node.id === 'hsk4_3_0');
  if (legacyIndex < 0) return catalog;
  const source = items[legacyIndex];
  const upper = {
    ...source, id: 'hsk4_upper_3_0', title: 'HSK 4 上册', title_my: 'HSK 4 · အတွဲ (၁)',
    subtitle: 'HSK 3.0 · 上册 · 500 词 · 1000 例句',
    subtitle_my: 'HSK 4 · အတွဲ (၁) · စကားလုံး ၅၀၀', item_count: 500,
  };
  const lower = {
    ...source, id: 'hsk4_lower_3_0', title: 'HSK 4 下册', title_my: 'HSK 4 · အတွဲ (၂)',
    subtitle: 'HSK 3.0 · 下册 · 500 词 · 1000 例句',
    subtitle_my: 'HSK 4 · အတွဲ (၂) · စကားလုံး ၅၀၀', item_count: 500,
  };
  return { ...catalog, items: [
    ...items.slice(0, legacyIndex), upper, lower, ...items.slice(legacyIndex + 1),
  ] };
}

export async function loadWordsCatalog(): Promise<LearningCatalog> {
  try {
    return splitLegacyHSK4Catalog(await fetchLocalJSON<LearningCatalog>(LOCAL_WORD_CATALOG + '?v=20261220-1'));
  } catch (_) {
    try {
      const fallback = splitLegacyHSK4Catalog(await fetchReleaseJSON<LearningCatalog>('words-catalog.json'));
      return { ...fallback, items: fallback.items.filter(node => node.level !== 'practical') };
    } catch (_) {
      const fallback = splitLegacyHSK4Catalog(await fetchRawJSON<LearningCatalog>('content/words/catalog.json'));
      return { ...fallback, items: fallback.items.filter(node => node.level !== 'practical') };
    }
  }
}

export async function loadSpeakingCatalog(): Promise<LearningCatalog> {
  try {
    return await fetchLocalJSON<LearningCatalog>(LOCAL_SPEAKING_CATALOG);
  } catch (_) {
    try {
      return await fetchReleaseJSON<LearningCatalog>('speaking-catalog.json');
    } catch (_) {
      return fetchRawJSON<LearningCatalog>('content/speaking/catalog.json');
    }
  }
}

export async function loadPatternsCatalog(): Promise<LearningCatalog> {
  try {
    return await fetchLocalJSON<LearningCatalog>('learning/patterns/patterns-catalog.json');
  } catch (_) {
    try {
      return await fetchReleaseJSON<LearningCatalog>('patterns-catalog.json');
    } catch (_) {
      return fetchRawJSON<LearningCatalog>('content/patterns/catalog.json');
    }
  }
}

export async function loadPatternPack(node: LearningCatalogNode): Promise<LearningPatternPack> {
  const releaseAsset = String(node.data_url || '').trim();
  if (!/^[a-z0-9][a-z0-9-]*\.json$/i.test(releaseAsset)) {
    throw new Error(learningContentText('这个句型分类还没有公开数据包', 'ဤဝါကျပုံစံအမျိုးအစားအတွက် ဒေတာအုပ်စု မရှိသေးပါ'));
  }
  try {
    return await fetchLocalJSON<LearningPatternPack>(`learning/patterns/${releaseAsset}`);
  } catch (_) {
    try {
      return await fetchReleaseJSON<LearningPatternPack>(releaseAsset);
    } catch (_) {
      return fetchRawJSON<LearningPatternPack>(`dist/${releaseAsset}`);
    }
  }
}

export async function loadWordPack(
  node: LearningCatalogNode,
  onEnriched?: (words: LearningWord[]) => void,
): Promise<LearningWord[]> {
  const releaseAsset = (node.data_url || '').trim();
  const rawSource = (node.source_data || '').trim();
  // Practical V5 is a different dictionary: 16 separately cached category files,
  // not one 5939-item download and never an HSK audio lookup.
  const practicalMatch = /^practical_v5_(0[1-9]|1[0-6])$/.exec(String(node.id || ''));
  const localPack = practicalMatch
    ? `learning/words/practical_16_v5/category_${practicalMatch[1]}.json`
    : LOCAL_WORD_PACKS[String(node.level || '').trim().toLowerCase()];

  if (localPack) {
    try {
      const reviewedHSK = /^hsk[1-4](?:_(?:upper|lower))?_3_0$/.test(String(node.id || ''));
      // A new URL prevents an older browser/CDN text snapshot from masking edits.
      const textPath = practicalMatch ? localPack + '?v=20261220-1' : reviewedHSK ? localPack + '?v=' + REVIEWED_HSK_VERSION : localPack;
      const local = await applyHSKWordUpdates(node, normalizeWordPack(await fetchLocalJSON<RawWordPack>(textPath)), reviewedHSK);
      if (practicalMatch && local.length !== node.item_count) throw Error('Invalid practical pack count');
      if (local.length > 0) {
        // Never gate the first visible word card on GitHub availability.
        // Keep remote-only POS/usage enrichments, but apply them later and only
        // while the caller still has this category open.
        if (!reviewedHSK && releaseAsset && onEnriched) {
          const cacheKey = `${localPack}:${releaseAsset}`;
          let pending = enrichedWordPackRequests.get(cacheKey);
          if (!pending) {
            pending = fetchReleaseJSON<RawWordPack>(releaseAsset)
              .then((remote) => applyHSKWordUpdates(node, mergeWordLists(local, normalizeWordPack(remote))))
              .catch((error) => {
                enrichedWordPackRequests.delete(cacheKey);
                throw error;
              });
            enrichedWordPackRequests.set(cacheKey, pending);
          }
          void pending.then(onEnriched).catch(() => undefined);
        }
        return local;
      }
    } catch (_) {
      // Never substitute the retired practical vocabulary when a new category fails.
      if (practicalMatch) throw Error(learningContentText('分类词汇加载失败，请重试', 'ဝေါဟာရများ ဖွင့်မရပါ။ ထပ်နှိပ်ပါ။'));
      // Older deployments may lack the bundled HSK pack; use offline/remote fallbacks.
    }
  }

  // Downloaded R2 ZIPs contain recorded audio and may contain an older text
  // snapshot. Prefer reviewed website text; retain old packs as offline fallback.
  // The original numeric word/example IDs continue to select the same recordings.
  if (r2WordPackRequiresDownload(String(node.id || '')) && /^hsk[2-4](?:_(?:upper|lower))?_3_0$/.test(String(node.id || ''))) {
    try {
      const downloaded = await loadR2WordPackWords(String(node.id));
      const ready = await applyHSKWordUpdates(node, normalizeWordPack(downloaded));
      if (ready.length) return ready;
    } catch (_) { /* continue with the legacy remote text fallback */ }
  }

  if (releaseAsset) {
    try {
      const primary = await applyHSKWordUpdates(node, normalizeWordPack(await fetchReleaseJSON<RawWordPack>(releaseAsset)));
      if (!rawSource) return primary;

      // The compact release pack can carry richer POS/usage fields while the
      // public source pack often has two classroom examples. Merge by Hanzi so
      // Telegram gets the useful parts of both formats without changing IDs.
      try {
        const supplemental = normalizeWordPack(await fetchRawJSON<RawWordPack>(rawSource));
        return applyHSKWordUpdates(node, mergeWordLists(primary, supplemental, true));
      } catch (_) {
        return primary;
      }
    } catch (error) {
      if (!rawSource) throw error;
      return applyHSKWordUpdates(node, normalizeWordPack(await fetchRawJSON<RawWordPack>(rawSource)));
    }
  }

  if (!rawSource) throw new Error(learningContentText('这个单词分类还没有公开数据包', 'ဤစကားလုံးအမျိုးအစားအတွက် ဒေတာအုပ်စု မရှိသေးပါ'));
  return applyHSKWordUpdates(node, normalizeWordPack(await fetchRawJSON<RawWordPack>(rawSource)));
}

export async function loadSpeakingPack(node: LearningCatalogNode): Promise<SpeakingPack> {
  const localPack = LOCAL_SPEAKING_PACKS[String(node.id || '').trim()];
  if (localPack) {
    try {
      return normalizeSpeakingPack(await fetchLocalJSON<RawSpeakingPack>(localPack));
    } catch (_) {
      // Older deployments can still use the release/raw fallbacks below.
    }
  }

  const releaseAsset = (node.data_url || '').trim();
  if (releaseAsset) {
    try {
      return normalizeSpeakingPack(await fetchReleaseJSON<RawSpeakingPack>(releaseAsset));
    } catch (error) {
      const rawSource = (node.source_data || '').trim();
      if (!rawSource) throw error;
      return normalizeSpeakingPack(await fetchRawJSON<RawSpeakingPack>(rawSource));
    }
  }

  const rawSource = (node.source_data || '').trim();
  if (!rawSource) throw new Error(learningContentText('这个短句分类还没有公开数据包', 'ဤဝါကျတိုအမျိုးအစားအတွက် ဒေတာအုပ်စု မရှိသေးပါ'));
  return normalizeSpeakingPack(await fetchRawJSON<RawSpeakingPack>(rawSource));
}

export function flattenCatalogLeaves(nodes?: LearningCatalogNode[]): LearningCatalogNode[] {
  const result: LearningCatalogNode[] = [];
  const walk = (items?: LearningCatalogNode[]) => {
    for (const item of items || []) {
      if (Array.isArray(item.children) && item.children.length > 0) walk(item.children);
      else result.push(item);
    }
  };
  walk(nodes);
  return result;
}

let activeAudio: HTMLAudioElement | null = null;
let speechRun = 0;
let cancelActiveSpeech: (() => void) | null = null;
let learningAudioElement: HTMLAudioElement | null = null;
let cancelNativeStrokeSpeech: (() => void) | null = null;

// Playback state is shared with short-phrase cards so their sound-wave
// indicator only animates while a real TTS audio element is playing.
export type LearningSpeechPlaybackState = Readonly<{ playing: boolean; text: string }>;
let learningSpeechPlayback: LearningSpeechPlaybackState = { playing: false, text: '' };
const learningSpeechPlaybackListeners = new Set<(state: LearningSpeechPlaybackState) => void>();

function publishLearningSpeechPlayback(playing: boolean, text = ''): void {
  const next = { playing, text: playing ? text : '' };
  if (learningSpeechPlayback.playing === next.playing && learningSpeechPlayback.text === next.text) return;
  learningSpeechPlayback = next;
  learningSpeechPlaybackListeners.forEach((listener) => {
    try { listener(next); } catch (_) { /* A visual listener cannot break speech. */ }
  });
}

export function subscribeLearningSpeechPlayback(listener: (state: LearningSpeechPlaybackState) => void): () => void {
  learningSpeechPlaybackListeners.add(listener);
  try { listener(learningSpeechPlayback); } catch (_) { /* no-op */ }
  return () => { learningSpeechPlaybackListeners.delete(listener); };
}

const SILENT_AUDIO_DATA_URI =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function getLearningAudioElement(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!learningAudioElement) {
    learningAudioElement = new Audio();
    learningAudioElement.preload = 'auto';
    learningAudioElement.setAttribute('playsinline', 'true');
  }
  return learningAudioElement;
}

/**
 * Call synchronously from the learner's pack tap. Reusing this same element
 * makes later automatic word reading much more reliable in iOS/Telegram WebView.
 */
export function unlockLearningAudio(): boolean {
  (window as any).TalkamiLibreTTS?.unlock?.();
  const audio = getLearningAudioElement();
  if (!audio) return false;
  releaseActiveAudio();
  try {
    audio.onended = null;
    audio.onerror = null;
    audio.src = SILENT_AUDIO_DATA_URI;
    audio.volume = 1;
    audio.playbackRate = 1;
    const result = audio.play();
    if (result && typeof result.catch === 'function') void result.catch(() => undefined);
    return true;
  } catch (_) {
    return false;
  }
}

function releaseActiveAudio(audio?: HTMLAudioElement) {
  if (audio && activeAudio !== audio) return;
  speechRun += 1;
  const current = activeAudio;
  activeAudio = null;
  const cancel = cancelActiveSpeech;
  cancelActiveSpeech = null;
  cancel?.();
  const cancelNative = cancelNativeStrokeSpeech;
  cancelNativeStrokeSpeech = null;
  cancelNative?.();
  publishLearningSpeechPlayback(false);
  if (!current) return;
  try {
    current.pause();
    current.onended = null;
    current.onerror = null;
    current.removeAttribute('src');
    current.load();
  } catch (_) {
    // Ignore cleanup failures from older Telegram WebViews.
  }
}

function isDragonHdOmniVoice(voice: string): boolean {
  return String(voice || '').toLowerCase().includes(':dragonhdomnilatestneural');
}

function containsMyanmarScript(text: string): boolean {
  return /[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]/.test(text || '');
}

function normalizeTextForVoice(text: string, voice: string, locale: string): string {
  const value = String(text || '');
  if (!isDragonHdOmniVoice(voice)) return value;
  const normalizedLocale = String(locale || '').trim().toLowerCase();
  const isMyanmar = normalizedLocale === 'my' || normalizedLocale.startsWith('my-') || containsMyanmarScript(value);
  if (!isMyanmar) return value;

  // Keep learner-visible Burmese untouched. Match the Android app's TTS-only
  // compatibility rule for Dragon HD Omni:
  // U+104A Myanmar comma -> ASCII comma, U+104B Myanmar full stop -> ASCII full stop.
  return value.replace(/၊/g, ',').replace(/။/g, '.');
}

function buildLibreTTSURL(
  text: string,
  voice: string,
  locale: string,
  ratePercent: number,
  preserveLanguageVoice = false,
  neutralSpeech = false,
  independentRate = false,
): string {
  const settings = loadTTSConfig();
  const url = new URL(settings.endpoint || LEARNING_TTS_ENDPOINT, window.location.origin);
  // Short-phrase narration must not inherit expressive options from an endpoint.
  if (neutralSpeech) {
    ['style', 'styledegree', 'emotion'].forEach(key => url.searchParams.delete(key));
  }
  voice = preserveLanguageVoice ? voice : settings.voice || voice;
  ratePercent = Math.max(-50, Math.min(80, Math.round(((1 + ratePercent / 100) * (independentRate ? 1 : settings.rate) - 1) * 100)));
  const normalizedText = normalizeTextForVoice(text, voice, locale);

  // Standard Microsoft-compatible query values.
  url.searchParams.set('t', normalizedText);
  url.searchParams.set('v', voice);
  url.searchParams.set('r', String(ratePercent));
  url.searchParams.set('p', String(neutralSpeech ? 0 : settings.pitch));
  url.searchParams.set('o', 'audio-24khz-48kbitrate-mono-mp3');

  // Dragon HD Omni-compatible endpoints can consume these generation controls.
  // They are intentionally attached only to Omni requests; legacy voices keep
  // the original request shape.
  if (isDragonHdOmniVoice(voice)) {
    url.searchParams.set('temperature', String(LEARNING_OMNI_PARAMETERS.temperature));
    url.searchParams.set('top_p', String(LEARNING_OMNI_PARAMETERS.top_p));
    url.searchParams.set('top_k', String(LEARNING_OMNI_PARAMETERS.top_k));
    url.searchParams.set('cfg_scale', String(LEARNING_OMNI_PARAMETERS.cfg_scale));
    url.searchParams.set(
      'parameters',
      [
        `temperature=${LEARNING_OMNI_PARAMETERS.temperature}`,
        `top_p=${LEARNING_OMNI_PARAMETERS.top_p}`,
        `top_k=${LEARNING_OMNI_PARAMETERS.top_k}`,
        `cfg_scale=${LEARNING_OMNI_PARAMETERS.cfg_scale}`,
      ].join(';'),
    );
  }

  return url.toString();
}


async function resolveJSONPostSpeechSource(
  text: string,
  voice: string,
  locale: string,
  ratePercent: number,
  preserveLanguageVoice = false,
  neutralSpeech = false,
  independentRate = false,
): Promise<{ url: string; revoke: boolean }> {
  const settings = loadTTSConfig();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  const started = Date.now();
  const effectiveVoice = preserveLanguageVoice ? voice : settings.voice || voice;
  const normalizedText = normalizeTextForVoice(text, effectiveVoice, locale);
  const effectiveRate = Math.max(0.5, Math.min(1.8, (1 + ratePercent / 100) * (independentRate ? 1 : settings.rate)));
  const body = {
    text: normalizedText,
    voice: effectiveVoice,
    locale,
    rate: Number(effectiveRate.toFixed(2)),
    pitch: neutralSpeech ? 0 : settings.pitch,
    format: 'mp3',
    output_format: 'audio-24khz-48kbitrate-mono-mp3',
  };
  addTelegramDiagnostic('tts', 'request_start', {
    protocol: 'json-post',
    authenticated: Boolean(settings.apiKey),
    chars: normalizedText.length,
  });
  try {
    const response = await fetch(settings.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...ttsAuthHeaders(settings),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'error',
    });
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    addTelegramDiagnostic('tts', 'http_response', {
      status: response.status,
      elapsedMs: Date.now() - started,
      protocol: 'json-post',
      contentType: contentType.slice(0, 80),
    });
    if (!response.ok || !contentType.includes('audio')) {
      throw new Error(`TTS JSON POST failed (${response.status})`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error('Empty TTS audio');
    addTelegramDiagnostic('tts', 'request_complete', {
      durationMs: Date.now() - started,
      bytes: blob.size,
      protocol: 'json-post',
    });
    return { url: URL.createObjectURL(blob), revoke: true };
  } catch (error: any) {
    addTelegramDiagnostic('tts', 'request_error', {
      message: error?.name === 'AbortError' ? 'timeout' : (error?.message || 'TTS request failed'),
      protocol: 'json-post',
    });
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

const LEARNING_TTS_CACHE = 'talkami-learning-tts-v2';
const MAX_CACHED_TTS_TEXT_LENGTH = 160;

async function resolveCachedSpeechSource(
  url: string,
  text: string,
): Promise<{ url: string; revoke: boolean }> {
  const settings = loadTTSConfig();
  if (settings.endpoint && settings.apiKey) {
    // An authenticated endpoint needs fetch: Audio.src cannot carry auth headers.
    // Keep keys out of URLs and CacheStorage, including cache keys.
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    const started = Date.now();
    addTelegramDiagnostic('tts', 'request_start', { protocol: settings.protocol, authenticated: true, chars: text.length });
    try {
      const response = await fetch(url, { headers: ttsAuthHeaders(settings), signal: controller.signal, cache: 'no-store', redirect: 'error' });
      addTelegramDiagnostic('tts', 'http_response', { status: response.status, elapsedMs: Date.now() - started, protocol: settings.protocol });
      if (!response.ok || !String(response.headers.get('content-type') || '').toLowerCase().includes('audio')) throw new Error(`TTS request failed (${response.status})`);
      const blob = await response.blob();
      if (!blob.size) throw new Error('Empty TTS audio');
      addTelegramDiagnostic('tts', 'request_complete', { durationMs: Date.now() - started, bytes: blob.size, protocol: settings.protocol });
      return { url: URL.createObjectURL(blob), revoke: true };
    } catch (error: any) {
      addTelegramDiagnostic('tts', 'request_error', { message: error?.message || 'TTS request failed', protocol: settings.protocol });
      throw error;
    } finally { window.clearTimeout(timeout); }
  }
  if (
    typeof window === 'undefined' ||
    !('caches' in window) ||
    String(text || '').length > MAX_CACHED_TTS_TEXT_LENGTH
  ) {
    return { url, revoke: false };
  }

  try {
    const cache = await caches.open(LEARNING_TTS_CACHE);
    let response = await cache.match(url);

    if (!response) {
      const fetched = await fetch(url, { cache: 'no-store' });
      if (!fetched.ok) return { url, revoke: false };
      const contentType = String(fetched.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('audio')) return { url, revoke: false };
      response = fetched;
      void cache.put(url, fetched.clone()).catch(() => undefined);
    }

    const blob = await response.blob();
    if (!blob.size) return { url, revoke: false };
    return { url: URL.createObjectURL(blob), revoke: true };
  } catch (_) {
    // Some Telegram/private WebViews expose CacheStorage but deny access.
    // Fall back to the normal network URL without breaking playback.
    return { url, revoke: false };
  }
}

async function playSpeech(
  text: string, voice: string, locale: string, rate: number, runID: number,
  preserveLanguageVoice = false,
  neutralSpeech = false,
  independentRate = false,
  builtInStudy = false,
): Promise<boolean> {
  if (runID !== speechRun || !text.trim()) return false;
  const builtIn = (window as any).TalkamiLibreTTS;
  if (builtInStudy && builtIn?.localSelected?.()) {
    const p = builtIn.play(text, undefined, getLearningAudioElement());
    const cancel = () => p.cancel();
    cancelActiveSpeech = cancel;
    publishLearningSpeechPlayback(true, text);
    try { return await p.done; }
    catch (_) { return false; }
    finally { if (cancelActiveSpeech === cancel) { cancelActiveSpeech = null; publishLearningSpeechPlayback(false); } }
  }
  const audio = getLearningAudioElement();
  if (!audio) return false;

  const ratePercent = Math.max(-50, Math.min(80, Math.round((rate - 1) * 100)));
  const settings = loadTTSConfig();
  const networkURL = builtInStudy
    ? (window as any).TalkamiLibreTTS?.url(text.trim())
    : buildLibreTTSURL(text.trim(), voice, locale, ratePercent, preserveLanguageVoice, neutralSpeech, independentRate);
  if (!networkURL) return false;
  let source: { url: string; revoke: boolean };
  try {
    source = builtInStudy ? { url: networkURL, revoke: false }
      : settings.endpoint && settings.protocol === 'json-post'
        ? await resolveJSONPostSpeechSource(text.trim(), voice, locale, ratePercent, preserveLanguageVoice, neutralSpeech, independentRate)
        : await resolveCachedSpeechSource(networkURL, text.trim());
  } catch (_) {
    return false;
  }

  if (runID !== speechRun) {
    if (source.revoke) URL.revokeObjectURL(source.url);
    return false;
  }

  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (played: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onended = null;
      audio.onerror = null;
      audio.onpause = null;
      audio.onplaying = null;
      if (builtInStudy && activeAudio === audio) {
        try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (_) {}
      }
      if (source.revoke) {
        try { URL.revokeObjectURL(source.url); } catch (_) { /* noop */ }
      }
      if (activeAudio === audio && cancelActiveSpeech === cancel) {
        activeAudio = null;
        publishLearningSpeechPlayback(false);
      }
      if (cancelActiveSpeech === cancel) cancelActiveSpeech = null;
      resolve(played);
    };
    const cancel = () => finish(false);
    cancelActiveSpeech = cancel;
    activeAudio = audio;
    try {
      audio.src = source.url;
      audio.preload = 'auto';
      audio.volume = 1;
      audio.playbackRate = 1; // synthesis rate is already in the request
      const stillCurrent = () => !settled && runID === speechRun && activeAudio === audio && cancelActiveSpeech === cancel;
      if (builtInStudy) timer = setTimeout(cancel, 12000);
      const markPlaying = () => {
        if (stillCurrent()) {
          if (builtInStudy) { clearTimeout(timer); timer = setTimeout(cancel, 180000); }
          publishLearningSpeechPlayback(true, text.trim());
        }
      };
      audio.onplaying = markPlaying;
      audio.onpause = () => {
        if (stillCurrent()) publishLearningSpeechPlayback(false);
      };
      audio.onended = () => {
        addTelegramDiagnostic('tts', 'play_complete', { locale, chars: text.length });
        finish(true);
      };
      audio.onerror = () => {
        addTelegramDiagnostic('tts', 'play_error', { locale, chars: text.length });
        cancel();
      };
      // play() resolves when playback starts. A late promise from a cancelled
      // request must never restart the animation for a newer audio request.
      void audio.play().then(markPlaying).catch(() => {
        addTelegramDiagnostic('tts', 'play_rejected', { locale, chars: text.length });
        cancel();
      });
    } catch (_) {
      cancel();
    }
  });
}

async function playWithFallback(text: string, locale: string, rate: number, runID: number): Promise<boolean> {
  // Burmese TTS is intentionally disabled. Burmese remains visible as learning
  // text, but only Chinese study content is sent to speech providers.
  if (locale === 'my-MM') return false;

  const played = await playSpeech(text, LEARNING_OMNI_VOICE, locale, rate, runID);
  if (played || runID !== speechRun || loadTTSConfig().voice) return played;
  return playSpeech(text, 'zh-CN-XiaoyanNeural', locale, rate, runID);
}

async function playChildChinese(text: string, rate: number, runID: number): Promise<boolean> {
  // Child and general Chinese currently share Dragon HD Omni. Do not request
  // that identical voice twice before the Xiaoyan compatibility fallback.
  return playWithFallback(text, 'zh-CN', rate, runID);
}

function stripMyanmarForSpeech(text: string): string {
  return String(text || '')
    .replace(/[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function speakText(
  text: string,
  voice = LEARNING_OMNI_VOICE,
  locale = 'zh-CN',
  rate = 0.9,
): Promise<boolean> {
  if (String(locale || '').toLowerCase().startsWith('my')) return false;
  const spokenText = stripMyanmarForSpeech(text);
  if (!spokenText) return false;
  releaseActiveAudio();
  return playSpeech(spokenText, voice, locale, rate, speechRun);
}

/**
 * Dedicated short-phrase TTS, shared by Chinese phrases, Burmese explanations,
 * examples and phrase AI. Keep one neutral Dragon HD Omni narrator even if
 * global TTS settings select another voice. Never silently switch to Nilar
 * or browser voices when that exact voice fails.
 */
export async function speakPhraseCardText(text: string, rate = 0.9): Promise<boolean> {
  const value = String(text || '').trim();
  if (!value) return false;
  releaseActiveAudio();
  const locale = containsMyanmarScript(value) ? 'my-MM' : 'zh-CN';
  if (locale === 'zh-CN') return speakChineseDevice(value, rate);
  return playSpeech(value, LEARNING_OMNI_VOICE, locale, rate, speechRun, true, true);
}

/** Short-phrase study audio uses the course rate, never the generic TTS rate
 * also used by AI. Teacher audio continues through speakPhraseTeacherReply. */
// TALKAMI_SPOKEN5000_V14V4: play installed per-ID MP3 without touching the
// existing TTS/stop/pause lifecycle. On cache miss, use the current TTS source.
function playSpoken5000CachedClip(blob: Blob, text: string, rate: number, runID: number): Promise<boolean> {
  if (runID !== speechRun) return Promise.resolve(false);
  const audio = getLearningAudioElement();
  if (!audio) return Promise.resolve(false);
  const objectURL = URL.createObjectURL(blob);
  return new Promise<boolean>(resolve => {
    let finished = false;
    const timer = setTimeout(() => finish(false), 15000);
    const finish = (played: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      audio.onended = null;
      audio.onerror = null;
      URL.revokeObjectURL(objectURL);
      if (activeAudio === audio) {
        activeAudio = null;
        if (cancelActiveSpeech === cancel) cancelActiveSpeech = null;
        publishLearningSpeechPlayback(false);
        try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (_) { /* ignore */ }
      }
      resolve(played);
    };
    const cancel = () => finish(false);
    cancelActiveSpeech = cancel;
    activeAudio = audio;
    audio.src = objectURL;
    audio.preload = 'auto';
    audio.playbackRate = Math.max(0.65, Math.min(1.25, rate));
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    try {
      void audio.play().then(() => {
        if (runID === speechRun) publishLearningSpeechPlayback(true, text);
      }).catch(() => finish(false));
    } catch (_) { finish(false); }
  });
}

export async function speakPhraseLearningText(text: string, rate = 0.9): Promise<boolean> {
  const value = String(text || '').trim();
  if (!value) return false;
  releaseActiveAudio();
  const locale = containsMyanmarScript(value) ? 'my-MM' : 'zh-CN';
  const runID = speechRun;
  if (locale === 'zh-CN') {
    try {
      const recorded = await resolveSpoken5000RecordedText(value);
      if (runID !== speechRun) return false;
      if (recorded && await playSpoken5000CachedClip(recorded, value, rate, runID)) return true;
    } catch (_) { /* unreadable recording, continue with the configured TTS */ }
    if (runID !== speechRun) return false;
  }
  if (locale === 'zh-CN') {
    const played = await playSpeech(value, LEARNING_OMNI_VOICE, locale, rate, runID, true, true, true, true);
    if (played || runID !== speechRun) return played;
    return speakStrokeWithBrowserVoice(value, rate, runID);
  }
  return playSpeech(value, loadPhraseReadingVoices().myanmar, locale, rate, runID, true, true, true);
}

/** AI teacher speech always uses Xiaoyue Dragon HD Omni, independently of
 * study-card voice choices. Mixed Chinese + Burmese text is sent intact, never
 * stripped, and no other narrator silently replaces the selected teacher. */
export async function speakPhraseTeacherReply(text: string, rate = 0.9): Promise<boolean> {
  const spoken = String(text || '').trim();
  if (!spoken) return false;
  releaseActiveAudio();
  const locale = containsMyanmarScript(spoken) ? 'my-MM' : 'zh-CN';
  return playSpeech(spoken, DEFAULT_AI_TEACHER_TTS_VOICE, locale, rate, speechRun, true, true, true);
}

export async function speakChinese(text: string, rate = 0.9): Promise<boolean> {
  return speakChineseDevice(text, rate);
}

export async function speakChineseChild(text: string, rate = 0.9): Promise<boolean> {
  return speakChineseDevice(text, rate);
}


/** Usage notes are read by the same neutral speaker as the sentence cards. */
export async function speakLearningExplanation(text: string, rate = 0.9): Promise<boolean> {
  return speakPhraseCardText(text, rate);
}

function escapeSpeechSSMLText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function speakChineseChildPhoneme(
  text: string,
  sapiPhoneme: string,
  rate = 0.9,
): Promise<boolean> {
  const spokenText = String(text || '').trim();
  const phoneme = String(sapiPhoneme || '').trim();
  if (!spokenText) return false;
  if (!phoneme || !/^[a-z0-9\s-]+$/i.test(phoneme)) {
    return speakChineseChild(spokenText, rate);
  }

  const ssmlFragment = `<phoneme alphabet="sapi" ph="${phoneme}">${escapeSpeechSSMLText(spokenText)}</phoneme>`;
  releaseActiveAudio();
  return playChildChinese(ssmlFragment, rate, speechRun);
}

/**
 * Browser speech is a last resort when the configured TTS endpoint is down.
 * It shares the same cancellation lifecycle as streamed audio so closing the
 * stroke panel or requesting a different word cannot leave a voice speaking.
 */
function speakStrokeWithBrowserVoice(text: string, rate: number, runID: number): Promise<boolean> {
  if (runID !== speechRun || typeof window === 'undefined'
    || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    return Promise.resolve(false);
  }
  const synthesis = window.speechSynthesis;
  return new Promise<boolean>((resolve) => {
    let utterance: SpeechSynthesisUtterance;
    try {
      utterance = new SpeechSynthesisUtterance(text);
    } catch (_) {
      resolve(false);
      return;
    }
    utterance.lang = 'zh-CN';
    utterance.rate = Math.max(0.65, Math.min(1.1, rate));
    // Prefer a Chinese voice. The lang hint still works before voices finish loading.
    try {
      const voice = synthesis.getVoices().find((item) => /^zh[-_]/i.test(item.lang));
      if (voice) utterance.voice = voice;
    } catch (_) { /* use the requested locale */ }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      utterance.onend = null;
      utterance.onerror = null;
      if (cancelNativeStrokeSpeech === cancel) cancelNativeStrokeSpeech = null;
      resolve(ok);
    };
    const cancel = () => {
      try { synthesis.cancel(); } catch (_) { /* ignore unsupported cancellation */ }
      finish(false);
    };
    cancelNativeStrokeSpeech = cancel;
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);
    if (runID !== speechRun) {
      cancel();
      return;
    }
    try { synthesis.speak(utterance); } catch (_) { finish(false); }
  });
}

/**
 * A stroke-name TTS request must contain spoken Chinese, never a standalone
 * SSML <phoneme> fragment. LibreTTS and third-party plain-text endpoints can
 * otherwise pronounce the XML itself (or reject it entirely).
 */
const confirmedStrokeNames=new Set(["横","竖","撇","捺","点","提","横折","横钩","竖钩","弯钩","斜钩","卧钩","竖提","横提","撇点","撇折","竖折","竖弯","横撇","横折钩","横折提","横折弯","竖弯钩","竖折撇","竖折折","横折折","横折弯钩","横撇弯钩","竖折折钩","横折折撇","横折折折","横折折折钩"]);
function playLocalStroke(name:string,rate:number,runID:number):Promise<boolean>{
 if(runID!==speechRun||!confirmedStrokeNames.has(name))return Promise.resolve(false);
 const audio=getLearningAudioElement();if(!audio)return Promise.resolve(false);
 return new Promise(resolve=>{
  let done=false;
  const finish=(ok:boolean)=>{if(done)return;done=true;clearTimeout(timer);if(activeAudio===audio&&cancelActiveSpeech===cancel){activeAudio=null;cancelActiveSpeech=null;audio.onended=null;audio.onerror=null;try{audio.pause();audio.removeAttribute('src')}catch(_){}publishLearningSpeechPlayback(false)}resolve(ok)};
  const cancel=()=>finish(false);
  const timer=setTimeout(cancel,8000);
  activeAudio=audio;cancelActiveSpeech=cancel;
  audio.src='/audio/strokes/'+encodeURIComponent(name)+'.mp3';audio.playbackRate=Math.max(.5,Math.min(1.5,rate));audio.volume=1;
  audio.onended=()=>finish(true);audio.onerror=cancel;
  try{void audio.play().catch(cancel)}catch(_){cancel()}
 });
}
export async function speakChineseStrokeName(text: string, rate = 0.82): Promise<boolean> {
  const stroke = stripMyanmarForSpeech(text);
  if (!stroke) return false;
  releaseActiveAudio();
  const runID = speechRun;
  const recorded=await playLocalStroke(stroke,rate,runID);
  if(recorded||runID!==speechRun)return recorded;
  const played = await playSpeech(stroke, LEARNING_STROKE_VOICE, 'zh-CN', rate, runID, true, true, true, true);
  if (played || runID !== speechRun) return played;
  return speakStrokeWithBrowserVoice(stroke, rate, runID);
}

export async function speakMyanmar(_text: string, _rate = 0.9): Promise<boolean> {
  // Kept as a compatibility export for older learning components.
  // Burmese TTS has been removed from the product.
  return false;
}

/** Pause/resume the active shared TTS audio without requesting or re-synthesizing
 * the sentence. Used by the HSK inline play/pause control. */
export function pauseLearningSpeech(): boolean {
  const audio = activeAudio;
  if (!audio || !cancelActiveSpeech || audio.paused) return false;
  try { audio.pause(); return true; }
  catch (_) { return false; }
}

export async function resumeLearningSpeech(): Promise<boolean> {
  const audio = activeAudio;
  if (!audio || !cancelActiveSpeech || !audio.paused) return false;
  try { await audio.play(); return true; }
  catch (_) { return false; }
}

export function stopLearningSpeech(): void {
  releaseActiveAudio();
}

export async function speakChineseThenMyanmar(
  chinese: string,
  _myanmar: string,
  rate = 0.9,
): Promise<boolean> {
  // Compatibility helper: translations stay on screen, speech is Chinese only.
  return speakChinese(chinese, rate);
}

export async function speakChineseChildThenMyanmar(
  chinese: string,
  _myanmar: string,
  rate = 0.9,
): Promise<boolean> {
  // Compatibility helper: translations stay on screen, speech is Chinese only.
  return speakChineseChild(chinese, rate);
}


// Word/example fallback: built-in LibreTTS first, then device speech if unavailable.
export async function speakChineseDevice(text: string, rate = 0.9): Promise<boolean> {
  const value = stripMyanmarForSpeech(text);
  if (!value) return false;
  releaseActiveAudio();
  const runID = speechRun;
  const played = await playSpeech(value, LEARNING_OMNI_VOICE, 'zh-CN', rate, runID, true, true, true, true);
  if (played || runID !== speechRun) return played;
  return speakStrokeWithBrowserVoice(value, rate, runID);
}
