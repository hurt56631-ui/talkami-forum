import { PINYIN_BASIC_AUDIO_SEEDS } from './TelegramPinyinData';

const DEFAULT_PINYIN_MANIFEST_URL = '/audio/pinyin/manifest.json';

export const PINYIN_AUDIO_MANIFEST_URL = (
  process.env.REACT_APP_PINYIN_AUDIO_MANIFEST_URL || DEFAULT_PINYIN_MANIFEST_URL
).trim();

const DB_NAME = 'talkami-pinyin-basic-audio-cache-v1';
const DB_VERSION = 1;
const AUDIO_STORE = 'audio';
const META_STORE = 'meta';
const MANIFEST_META_KEY = 'manifest';

export type PinyinAudioItem = {
  id: string;
  group: 'initials' | 'finals' | 'syllables' | 'tones';
  label: string;
  name: string;
  path: string;
  size?: number;
  sha256?: string;
  stream_url: string;
  fallback_url?: string;
};

export type PinyinAudioManifest = {
  schema_version: number;
  ready: boolean;
  kind: 'talkami-basic-pinyin-audio';
  content_version: string;
  repository?: string;
  release_tag?: string;
  groups?: Record<string, number>;
  total_items: number;
  total_source_bytes?: number;
  items: PinyinAudioItem[];
  [key: string]: any;
};

export type ResolvedPinyinAudioSource = {
  url: string;
  fallbackUrls: string[];
  local: boolean;
  revoke: boolean;
};

type AudioRecord = {
  id: string;
  blob: Blob;
  size: number;
  version: string;
  cachedAt: number;
};

type MetaRecord = {
  key: string;
  value: any;
  updatedAt: number;
};

const seedByID = new Map(PINYIN_BASIC_AUDIO_SEEDS.map((item) => [item.id, item]));

let dbPromise: Promise<IDBDatabase> | null = null;
let manifestPromise: Promise<PinyinAudioManifest> | null = null;
let manifestMemory: PinyinAudioManifest | null = null;
let manifestItems = new Map<string, PinyinAudioItem>();

function fallbackManifest(): PinyinAudioManifest {
  return {
    schema_version: 1,
    ready: true,
    kind: 'talkami-basic-pinyin-audio',
    content_version: '855c5ffc5dbd',
    repository: 'hurt56631-ui/talkami-learning-content',
    release_tag: 'pinyin-basic-v1',
    groups: { initials: 23, finals: 24, syllables: 16, tones: 160 },
    total_items: PINYIN_BASIC_AUDIO_SEEDS.length,
    items: PINYIN_BASIC_AUDIO_SEEDS.map((item) => ({
      id: item.id,
      group: item.group,
      label: item.label,
      name: item.name,
      path: item.path,
      stream_url: item.streamUrl,
      fallback_url: item.fallbackUrl,
    })),
  };
}

function requestResult<T = any>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB 请求失败'));
  });
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) db.createObjectStore(AUDIO_STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法打开拼音音频缓存'));
  });
  return dbPromise;
}

async function getMeta<T = any>(key: string): Promise<T | null> {
  const db = await openDB();
  const tx = db.transaction(META_STORE, 'readonly');
  const record = await requestResult<MetaRecord | undefined>(tx.objectStore(META_STORE).get(key));
  return record?.value ?? null;
}

async function setMeta(key: string, value: any): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(META_STORE, 'readwrite');
  await requestResult(tx.objectStore(META_STORE).put({ key, value, updatedAt: Date.now() } as MetaRecord));
}

function normalizeManifest(raw: any): PinyinAudioManifest {
  if (
    !raw
    || raw.ready !== true
    || raw.kind !== 'talkami-basic-pinyin-audio'
    || !Array.isArray(raw.items)
    || Number(raw.total_items) !== raw.items.length
  ) {
    throw new Error('基础拼音音频 manifest 不完整');
  }
  return raw as PinyinAudioManifest;
}

function indexManifest(manifest: PinyinAudioManifest) {
  manifestMemory = manifest;
  manifestItems = new Map(manifest.items.map((item) => [item.id, item]));
}

export async function loadPinyinAudioManifest(force = false): Promise<PinyinAudioManifest> {
  if (!force && manifestMemory) return manifestMemory;
  if (!force && manifestPromise) return manifestPromise;

  manifestPromise = (async () => {
    try {
      const response = await fetch(PINYIN_AUDIO_MANIFEST_URL, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`manifest 加载失败（${response.status}）`);
      const manifest = normalizeManifest(await response.json());
      indexManifest(manifest);
      try { await setMeta(MANIFEST_META_KEY, manifest); } catch (_) { /* best effort */ }
      return manifest;
    } catch (_) {
      const cached = await getMeta<PinyinAudioManifest>(MANIFEST_META_KEY).catch(() => null);
      if (cached) {
        try {
          const manifest = normalizeManifest(cached);
          indexManifest(manifest);
          return manifest;
        } catch (_) { /* fall through */ }
      }
      const manifest = fallbackManifest();
      indexManifest(manifest);
      try { await setMeta(MANIFEST_META_KEY, manifest); } catch (_) { /* best effort */ }
      return manifest;
    } finally {
      manifestPromise = null;
    }
  })();

  return manifestPromise;
}

export async function getCachedPinyinAudioBlob(audioID: string): Promise<Blob | null> {
  if (!audioID) return null;
  const db = await openDB();
  const tx = db.transaction(AUDIO_STORE, 'readonly');
  const record = await requestResult<AudioRecord | undefined>(tx.objectStore(AUDIO_STORE).get(audioID));
  if (!record?.blob) return null;
  if (manifestMemory && record.version !== manifestMemory.content_version) return null;
  return record.blob;
}

export function getPinyinAudioNetworkSource(audioID: string): ResolvedPinyinAudioSource | null {
  const seed = seedByID.get(audioID);
  if (!seed) return null;
  return {
    url: seed.streamUrl,
    fallbackUrls: [seed.fallbackUrl].filter(Boolean),
    local: false,
    revoke: false,
  };
}

export async function resolvePinyinAudioSource(audioID: string): Promise<ResolvedPinyinAudioSource | null> {
  // The files are deployed with the Mini App. Avoid IndexedDB startup
  // transactions and remote fallbacks on every tap (especially in WebView).
  return getPinyinAudioNetworkSource(audioID);
}
