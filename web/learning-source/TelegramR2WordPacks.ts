/**
 * Version-pinned R2 ZIP installer for HSK word decks and optional practical audio.
 * HSK1 and the existing 16-category JSON stay bundled with the site.
 * This is an offline installer, NOT a paid-content security boundary.
 */

type PackPart = {
  object: string;
  sha256: string | string[];
  min: number;
  max: number;
  words: number;
  examples: number;
  audio: number;
};

type PackDefinition = {
  id: string;
  version: number;
  requiredBeforeOpen: boolean;
  audioOnly: boolean;
  parts: PackPart[];
};

export type R2WordDownloadProgress = {
  phase: 'download' | 'verify' | 'unzip' | 'save';
  part: number;
  partCount: number;
  completed: number;
  total: number;
  resumedBytes?: number;
  speedBytesPerSecond?: number;
};

const PACKS: Record<string, PackDefinition> = {
  hsk2_3_0: {
    id: 'hsk2_3_0', version: 1, requiredBeforeOpen: true, audioOnly: false,
    parts: [{ object: 'hsk/hsk2.zip', sha256: '3f21b2d540538996968e746d0a50013fbd3c6a30aa5db05928d481a3cd68e12b',
      min: 301, max: 500, words: 200, examples: 400, audio: 600 }],
  },
  hsk3_3_0: {
    id: 'hsk3_3_0', version: 1, requiredBeforeOpen: true, audioOnly: false,
    parts: [{ object: 'hsk/hsk3.zip', sha256: '17ab972287e9e171cac50dff7aed98ca28c7913c7963898f369e93fe381b4d76',
      min: 501, max: 1000, words: 500, examples: 1000, audio: 1500 }],
  },
  // Legacy combined HSK4 pack is retained to read lessons installed before the split.
  hsk4_3_0: {
    id: 'hsk4_3_0', version: 1, requiredBeforeOpen: true, audioOnly: false,
    parts: [
      { object: 'hsk/hsk4_part1.zip', sha256: '5f27412dba3f430e4841a287e3853a55b8283eada272d76128f215f8c74964b0',
        min: 1001, max: 1500, words: 500, examples: 1000, audio: 1500 },
      { object: 'hsk/hsk4_part2.zip', sha256: '051989aea48d95917296830192893dd703009621a237854fdacafb8c4029caaf',
        min: 1501, max: 2000, words: 500, examples: 1000, audio: 1500 },
    ],
  },
  hsk4_upper_3_0: {
    id: 'hsk4_upper_3_0', version: 1, requiredBeforeOpen: true, audioOnly: false,
    parts: [
      { object: 'hsk/hsk4_part1.zip', sha256: '5f27412dba3f430e4841a287e3853a55b8283eada272d76128f215f8c74964b0',
        min: 1001, max: 1500, words: 500, examples: 1000, audio: 1500 },
    ],
  },
  hsk4_lower_3_0: {
    id: 'hsk4_lower_3_0', version: 1, requiredBeforeOpen: true, audioOnly: false,
    parts: [
      { object: 'hsk/hsk4_part2.zip', sha256: '051989aea48d95917296830192893dd703009621a237854fdacafb8c4029caaf',
        min: 1501, max: 2000, words: 500, examples: 1000, audio: 1500 },
    ],
  },
  practical_v5_01: {
    id: 'practical_v5_01', version: 1, requiredBeforeOpen: true, audioOnly: true,
    parts: [{ object: 'hsk/fenlei_1.zip', sha256: [
      '1a07e28fc58aee2cc72410df1c6f17aee575ae88343abc637f03edce35b710ae',
      'be8d9bf875f1a67e9f91c0c8b32a5e43a617dda20257662ba1646e071de09a2a',
    ], min: 1000001, max: 1000225, words: 225, examples: 299, audio: 524 }],
  },
  practical_v5_02: {
    id: 'practical_v5_02', version: 1, requiredBeforeOpen: true, audioOnly: true,
    // Category 02 source archive has not been provided for a pinned SHA-256 yet.
    // Exact word/example IDs, filenames, count, CRC and MP3 signatures are checked during installation.
    parts: [{ object: 'hsk/fenlei_2.zip', sha256: '',
      min: 1000226, max: 1000605, words: 378, examples: 594, audio: 972 }],
  },
};

// Each practical category uses its bundled JSON as the source of truth for
// word/example IDs, including non-contiguous and overlapping ID ranges.
// Pending R2 uploads return a named 404 and can be studied in text-only mode.
const ADDITIONAL_PRACTICAL_PACKS: Record<string, [number, number, number, number]> = {
  '03': [1000606, 1000760, 137, 213],
  '04': [1000761, 1001110, 350, 413],
  '05': [1000636, 1002040, 250, 277],
  '06': [1001356, 1001550, 195, 218],
  '07': [1001551, 1002036, 291, 320],
  '08': [1001841, 1003639, 254, 332],
  '09': [1000344, 1003029, 467, 467],
  '10': [1002556, 1003486, 254, 254],
  '11': [1000649, 1003030, 221, 221],
  '12': [1003031, 1003210, 180, 180],
  '13': [1000635, 1003440, 239, 239],
  '14': [1003441, 1003687, 184, 184],
  '15': [1003631, 1003740, 108, 108],
  '16': [1000402, 1004500, 767, 767],
};
for (const [category, [min, max, words, examples]] of Object.entries(ADDITIONAL_PRACTICAL_PACKS)) {
  const id = 'practical_v5_' + category;
  PACKS[id] = {
    id, version: 1, requiredBeforeOpen: true, audioOnly: true,
    parts: [{
      object: 'hsk/fenlei_' + Number(category) + '.zip',
      // Unpinned archives: verify ZIP CRC32 and every clip against bundled JSON.
      sha256: '', min, max, words, examples, audio: words + examples,
    }],
  };
}

/** Existing clients may already have one or both HSK4 parts installed.
 * Keep their verified IndexedDB records and unfinished Range chunks reusable.
 */
const HSK4_LEGACY_PARTS: Record<string, number> = {
  hsk4_upper_3_0: 0,
  hsk4_lower_3_0: 1,
};

const R2_BASE = (process.env.REACT_APP_R2_LEARNING_BASE_URL || 'https://cdn.865762.xyz').trim().replace(/\/+$/, '');
const DB_NAME = 'talkami_r2_wordpacks_v1';
const DB_VERSION = 2;
const AUDIO_STORE = 'audio';
const WORD_STORE = 'words';
const PACK_STORE = 'packs';
const MAX_ZIP_BYTES = 85 * 1024 * 1024;
const MAX_MP3_BYTES = 300 * 1024;
const MAX_ENTRIES = 3100;
const AUDIO_BATCH = 100;
const DOWNLOAD_STORE = 'download_chunks';
const CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_PARALLEL_CHUNKS = 3;

let database: Promise<IDBDatabase> | undefined;
let zipDecoder: Promise<any> | undefined;

export function r2WordPackDefinition(packID: string): PackDefinition | null {
  return PACKS[packID] || null;
}

export function r2WordPackRequiresDownload(packID: string): boolean {
  return Boolean(PACKS[packID]?.requiredBeforeOpen);
}

export function r2WordPackURL(packID: string, part = 0): string {
  const item = PACKS[packID]?.parts[part];
  if (!item) throw new Error('Unknown R2 word pack');
  const actual=packID==='hsk4_3_0'?(part===0?'hsk4_upper_3_0':'hsk4_lower_3_0'):packID;
  return '/api/word-pack/'+actual+'.zip';
}

function getDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('当前浏览器不支持离线课程存储'));
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        for (const name of [AUDIO_STORE, WORD_STORE, PACK_STORE, DOWNLOAD_STORE]) {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'key' });
        }
      };
      request.onerror = () => reject(request.error || new Error('无法打开课程存储'));
      request.onblocked = () => reject(new Error('离线课程数据库正被其他页面占用'));
      request.onsuccess = () => resolve(request.result);
    }).catch((err) => { database = undefined; throw err; });
  }
  return database;
}

async function readRecord(storeName: string, key: string): Promise<any | null> {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function writeRecords(storeName: string, records: any[]): Promise<void> {
  if (!records.length) return;
  const db = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    records.forEach((item) => store.put(item));
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('存储空间不足，请删除其他下载包后重试'));
    tx.onerror = () => { /* onabort provides the error */ };
  });
}

async function clearPack(packID: string): Promise<void> {
  const db = await getDatabase();
  const range = IDBKeyRange.bound(packID + '|', packID + '|\uffff');
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([PACK_STORE, WORD_STORE, AUDIO_STORE, DOWNLOAD_STORE], 'readwrite');
    const packStore = tx.objectStore(PACK_STORE);
    packStore.delete(packID);
    const partCursor = packStore.openKeyCursor(IDBKeyRange.bound(packID + '|part|', packID + '|part|\uffff'));
    partCursor.onsuccess = () => {
      const cursor = partCursor.result;
      if (cursor) { packStore.delete(cursor.primaryKey); cursor.continue(); }
    };
    for (const name of [WORD_STORE, AUDIO_STORE, DOWNLOAD_STORE]) {
      const store = tx.objectStore(name);
      const request = store.openKeyCursor(range);
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) { store.delete(cursor.primaryKey); cursor.continue(); }
      };
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('无法清理旧下载包'));
  });
}

export async function removeR2WordPack(packID: string): Promise<void> {
  if (PACKS[packID]) await clearPack(packID);
}

async function legacyHSK4PartReady(packID: string): Promise<boolean> {
  const index = HSK4_LEGACY_PARTS[packID];
  if (index === undefined) return false;
  const part = PACKS[packID].parts[0];
  const [marker, fullMarker, storedWords] = await Promise.all([
    readRecord(PACK_STORE, 'hsk4_3_0|part|' + index),
    readRecord(PACK_STORE, 'hsk4_3_0'),
    readRecord(WORD_STORE, 'hsk4_3_0|' + index),
  ]);
  if (!(marker?.version === 1 && marker?.complete === true)
    && !(fullMarker?.version === 1 && fullMarker?.complete === true)) return false;
  return Array.isArray(storedWords?.words) && storedWords.words.length === part.words;
}

export async function isR2WordPackInstalled(packID: string): Promise<boolean> {
  const pack = PACKS[packID];
  if (!pack) return false;
  const record = await readRecord(PACK_STORE, packID);
  if (record?.version === pack.version && record?.parts === pack.parts.length && record?.complete === true) return true;
  return legacyHSK4PartReady(packID);
}

export async function loadR2WordPackWords(packID: string): Promise<any[]> {
  const pack = PACKS[packID];
  if (!pack || pack.audioOnly || !(await isR2WordPackInstalled(packID))) {
    throw new Error('请先下载并安装完整的单词课程');
  }
  const legacyPart = HSK4_LEGACY_PARTS[packID];
  const ownMarker = await readRecord(PACK_STORE, packID);
  const useLegacy = legacyPart !== undefined
    && !(ownMarker?.version === pack.version && ownMarker?.complete === true);
  const all: any[] = [];
  for (let index = 0; index < pack.parts.length; index += 1) {
    const key = useLegacy ? 'hsk4_3_0|' + legacyPart : packID + '|' + index;
    const record = await readRecord(WORD_STORE, key);
    if (!Array.isArray(record?.words) || record.words.length !== pack.parts[index].words) {
      throw new Error('本地课程数据不完整，请删除后重新下载');
    }
    all.push(...record.words);
  }
  return all;
}

export async function getR2RecordedWordAudio(
  word: { id: string | number; level?: string; category_id?: string; __imported_local_word?: boolean },
  kind: 'word' | 'collocation' | 'example' = 'word', clipID?: string,
): Promise<Blob | null> {
  if (word.__imported_local_word) return null;
  const id = String(word.id);
  if (!/^\d+$/.test(id)) return null;
  const level = String(word.level || '').toLowerCase();
  let packID = level === 'practical' && /^(0[1-9]|1[0-6])$/.test(String(word.category_id || ''))
    ? 'practical_v5_' + word.category_id : '';
  if (/^[1-4]$/.test(level)) packID = 'hsk' + level + '_3_0';
  if (/^hsk[1-4]$/.test(level)) packID = level + '_3_0';
  // The recorded HSK4 audio keeps the original numeric IDs and has no
  // upper/lower metadata on each word. Route by ID, including favorite cards.
  if (packID === 'hsk4_3_0') {
    const numeric = Number(id);
    packID = numeric >= 1001 && numeric <= 1500 ? 'hsk4_upper_3_0'
      : numeric >= 1501 && numeric <= 2000 ? 'hsk4_lower_3_0' : '';
  }
  if (!PACKS[packID] || !(await isR2WordPackInstalled(packID))) return null;
  if (kind === 'collocation') return null;
  const file = kind === 'word' ? `audio/words/${id}.mp3`
    : clipID && /^\d+_ex\d{2}$/.test(clipID) && clipID.startsWith(id + '_ex')
      ? `audio/examples/${clipID}.mp3` : '';
  if (!file) return null;
  const record = await readRecord(AUDIO_STORE, packID + '|' + file);
  if (record?.blob instanceof Blob) return record.blob;
  if (HSK4_LEGACY_PARTS[packID] !== undefined && await legacyHSK4PartReady(packID)) {
    const legacyRecord = await readRecord(AUDIO_STORE, 'hsk4_3_0|' + file);
    if (legacyRecord?.blob instanceof Blob) return legacyRecord.blob;
  }
  return null;
}

function getZipDecoder(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('解压仅支持浏览器'));
  if ((window as any).JSZip) return Promise.resolve((window as any).JSZip);
  if (!zipDecoder) zipDecoder = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const base = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
    script.src = base + '/vendor/jszip-3.10.1.min.js';
    script.async = true;
    script.onload = () => (window as any).JSZip ? resolve((window as any).JSZip) : reject(new Error('解压器未加载'));
    script.onerror = () => reject(new Error('解压器加载失败，请联网后重试'));
    document.head.appendChild(script);
  }).catch((err) => { zipDecoder = undefined; throw err; });
  return zipDecoder;
}

function bytesFromHeaders(response: Response): { start: number; end: number; total: number } | null {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = Number(match[3]);
  return Number.isSafeInteger(total) && total > 0 && total <= MAX_ZIP_BYTES
    && start <= end && end < total ? { start, end, total } : null;
}

async function readResponseBytes(response: Response, maxBytes: number,
  signal: AbortSignal): Promise<Uint8Array> {
  if (!response.ok) throw new Error('ZIP 下载失败：HTTP ' + response.status);
  const buffer = new Uint8Array(await response.arrayBuffer());
  if (signal.aborted) throw new Error('下载已暂停');
  if (buffer.byteLength > maxBytes) throw new Error('ZIP 文件大小超出限制');
  return buffer;
}

/** Persist independently validated byte ranges. A reload only refetches missing ranges.
 * If a CDN ignores Range, fall back to a full GET with no unsafe byte stitching.
 */
async function fetchZIP(
  url: string, packID: string, partIndex: number, revision: number, signal: AbortSignal,
  report: (received: number, total: number, resumedBytes: number, speed: number) => void,
): Promise<ArrayBuffer> {
  const baseKey = packID + '|' + revision + '|' + partIndex + '|';
  // Keep fetching when an IndexedDB write is slow on mobile WebViews.
  const pendingWrites: Promise<void>[] = [];
  let writeFailure: unknown = null;
  const persistChunk = (records: any[]) => {
    pendingWrites.push(writeRecords(DOWNLOAD_STORE, records).catch(error => {
      if (!writeFailure) writeFailure = error;
    }));
  };
  const meta = await readRecord(DOWNLOAD_STORE, baseKey + 'meta');
  const savedFirst = meta?.url === url && meta?.revision === revision
    ? await readRecord(DOWNLOAD_STORE, baseKey + '0') : null;
  const resumeFirst = Number.isSafeInteger(meta?.total) && meta.total > 0
    && meta.total <= MAX_ZIP_BYTES && savedFirst?.bytes instanceof Blob
    && savedFirst.bytes.size === Math.min(CHUNK_BYTES, meta.total);
  const started = Date.now();
  let downloadedNow = 0;
  let total = 0;
  let firstBytes: Uint8Array;
  if (resumeFirst) {
    total = meta.total;
    firstBytes = new Uint8Array(await savedFirst.bytes.arrayBuffer());
  } else {
    const initial = await fetch(url, {
      credentials: 'omit', cache: 'default', headers: { Range: 'bytes=0-' + (CHUNK_BYTES - 1) }, signal,
    });
    if (initial.status === 404) {
      throw new Error('R2 尚未上传音频包：' + url.split('/').pop() + '（请上传到 hsk/ 目录）');
    }
    if (initial.status !== 206) {
      if (!initial.ok) throw new Error('下载失败：HTTP ' + initial.status + '，请检查 R2/CORS');
      const whole = await readResponseBytes(initial, MAX_ZIP_BYTES, signal);
      report(whole.byteLength, whole.byteLength, 0,
        whole.byteLength / Math.max(1, (Date.now() - started) / 1000));
      return whole.buffer as ArrayBuffer;
    }
    const firstRange = bytesFromHeaders(initial);
    if (!firstRange || firstRange.start !== 0
      || firstRange.end !== Math.min(firstRange.total - 1, CHUNK_BYTES - 1)) {
      // Some WebViews/CDN CORS configurations hide Content-Range.
      // Never mistake a partial 206 for a full archive; retry once without Range.
      const fallback = await fetch(url, { credentials: 'omit', cache: 'default', signal });
      if (fallback.status === 206) throw new Error('R2 跨域响应缺少 Content-Range，请在 CORS ExposeHeaders 中添加');
      const whole = await readResponseBytes(fallback, MAX_ZIP_BYTES, signal);
      report(whole.byteLength, whole.byteLength, 0,
        whole.byteLength / Math.max(1, (Date.now() - started) / 1000));
      return whole.buffer as ArrayBuffer;
    }
    total = firstRange.total;
    firstBytes = await readResponseBytes(initial, CHUNK_BYTES, signal);
    if (firstBytes.byteLength !== firstRange.end + 1) throw new Error('ZIP 首段长度不正确');
    if (meta && (meta.total !== total || meta.url !== url || meta.revision !== revision)) {
      await clearDownloadParts(baseKey);
    }
    persistChunk([
      { key: baseKey + 'meta', total, url, revision },
      { key: baseKey + '0', bytes: new Blob([firstBytes]) },
    ]);
    downloadedNow += firstBytes.byteLength;
  }
  const count = Math.ceil(total / CHUNK_BYTES);
  const chunks: (Uint8Array | null)[] = new Array(count).fill(null);
  let completed = 0;
  for (let i = 1; i < count; i += 1) {
    const record = await readRecord(DOWNLOAD_STORE, baseKey + i);
    const expected = Math.min(CHUNK_BYTES, total - i * CHUNK_BYTES);
    if (record?.bytes instanceof Blob && record.bytes.size === expected) {
      const saved = new Uint8Array(await record.bytes.arrayBuffer());
      chunks[i] = saved;
      completed += expected;
    }
  }
  const resumedBytes = completed + (resumeFirst ? firstBytes.byteLength : 0);
  chunks[0] = firstBytes;
  completed += firstBytes.byteLength;
  report(completed, total, resumedBytes, downloadedNow / Math.max(1, (Date.now() - started) / 1000));
  let cursor = 1;
  const worker = async () => {
    while (cursor < count) {
      if (signal.aborted) throw new Error('下载已暂停');
      const i = cursor++;
      if (chunks[i]) continue;
      const from = i * CHUNK_BYTES;
      const through = Math.min(total - 1, from + CHUNK_BYTES - 1);
      const res = await fetch(url, {
        credentials: 'omit', cache: 'default',
        headers: { Range: 'bytes=' + from + '-' + through }, signal,
      });
      if (res.status === 404) {
        throw new Error('R2 尚未上传音频包：' + url.split('/').pop() + '（请上传到 hsk/ 目录）');
      }
      if (res.status === 429 || res.status >= 500) {
        throw new Error('R2 下载服务暂时繁忙：HTTP ' + res.status + '，请稍后继续下载');
      }
      const range = bytesFromHeaders(res);
      if (res.status !== 206 || !range || range.start !== from || range.end !== through || range.total !== total) {
        // If the CDN ignores Range, cancel extra bodies before a single full GET.
        if (res.body) void res.body.cancel().catch(() => undefined);
        throw new Error('R2_RANGE_UNAVAILABLE');
      }
      const bytes = await readResponseBytes(res, through - from + 1, signal);
      if (bytes.byteLength !== through - from + 1) throw new Error('下载分段不完整');
      persistChunk([{ key: baseKey + i, bytes: new Blob([bytes]) }]);
      chunks[i] = bytes;
      completed += bytes.byteLength;
      downloadedNow += bytes.byteLength;
      report(completed, total, resumedBytes,
        downloadedNow / Math.max(1, (Date.now() - started) / 1000));
    }
  };
  const outcomes = await Promise.allSettled(
    Array.from({ length: Math.min(MAX_PARALLEL_CHUNKS, count - 1) }, () => worker()),
  );
  if (signal.aborted) throw new Error('下载已暂停');
  await Promise.all(pendingWrites);
  if (writeFailure) throw writeFailure;
  const errors = outcomes.filter((item): item is PromiseRejectedResult => item.status === 'rejected');
  if (errors.length) {
    if (!errors.some((item) => String(item.reason?.message || item.reason).includes('R2_RANGE_UNAVAILABLE'))) {
      throw errors[0].reason;
    }
    // CDN might honour the first range but ignore other ranges. Use one normal GET.
    // Never stitch an unexpected 200 response into a chunked ZIP.
    const fallback = await fetch(url, { credentials: 'omit', cache: 'default', signal });
    const whole = await readResponseBytes(fallback, MAX_ZIP_BYTES, signal);
    report(whole.byteLength, whole.byteLength, 0, whole.byteLength / Math.max(1, (Date.now() - started) / 1000));
    return whole.buffer as ArrayBuffer;
  }
  const full = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    if (!chunk) throw new Error('下载分段缺失');
    full.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return full.buffer as ArrayBuffer;
}

async function clearDownloadParts(prefix: string): Promise<void> {
  const db = await getDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DOWNLOAD_STORE, 'readwrite');
    const store = tx.objectStore(DOWNLOAD_STORE);
    const request = store.openKeyCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) { store.delete(cursor.primaryKey); cursor.continue(); }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('无法清理下载缓存'));
  });
}

async function verifySHA256(buffer: ArrayBuffer, expected: string | string[]): Promise<void> {
  const allowed = (Array.isArray(expected) ? expected : [expected]).filter(Boolean);
  if (!allowed.length) return; // Pending SHA-256 pin for Category 02: validate exact content below.
  if (!window.crypto?.subtle) throw new Error('浏览器不支持文件校验，请使用新版 Chrome 或 Telegram');
  const digest = await window.crypto.subtle.digest('SHA-256', buffer);
  const actual = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  if (!allowed.includes(actual)) throw new Error('ZIP 校验不符：R2 文件与批准的课程版本不同，请核对上传文件');
}

function verifyWordRows(rows: any, part: PackPart): any[] {
  if (!Array.isArray(rows) || rows.length !== part.words) throw new Error('课程单词数量不正确');
  const seen = new Set<number>();
  let examples = 0;
  for (const word of rows) {
    const id = Number(word?.id);
    if (!Number.isSafeInteger(id) || id < part.min || id > part.max || seen.has(id)
      || !String(word?.hanzi || '').trim()) throw new Error('单词编号或内容无效');
    seen.add(id);
    for (const ex of word.examples || []) {
      if (!new RegExp('^' + id + '_ex\\d{2}$').test(String(ex.id || ''))) throw new Error('例句编号不匹配');
      examples += 1;
    }
  }
  if (seen.size !== part.words || examples !== part.examples) throw new Error('课程例句数量不正确');
  return rows;
}


/** Normalize recordings from either our packaged audio/ tree or the original
 * category_XX__1_/123.mp3 export, without trusting archive directories.
 */
export function normalizeR2AudioPath(name: string, audioOnly: boolean): string | null {
  const normalized = /^audio\/(words|examples)\/(\d+(?:_ex\d{2})?)\.mp3$/.exec(name);
  if (normalized) {
    const isExample = /_ex\d{2}$/.test(normalized[2]);
    return (normalized[1] === (isExample ? 'examples' : 'words')) ? name : null;
  }
  if (!audioOnly) return null;
  const raw = /^(?:[A-Za-z0-9_-]+\/)?(\d+(?:_ex\d{2})?)\.mp3$/.exec(name);
  if (!raw) return null;
  const isExample = /_ex\d{2}$/.test(raw[1]);
  return 'audio/' + (isExample ? 'examples/' : 'words/') + raw[1] + '.mp3';
}

function expectedClipNames(words: any[]): Set<string> {
  const expected = new Set<string>();
  for (const word of words) {
    expected.add('audio/words/' + String(word.id) + '.mp3');
    for (const ex of word.examples || []) expected.add('audio/examples/' + String(ex.id) + '.mp3');
  }
  return expected;
}

async function loadPracticalExpectedRows(packID: string, part: PackPart): Promise<any[]> {
  const match = /^practical_v5_(0[1-9]|1[0-6])$/.exec(packID);
  if (!match || typeof window === 'undefined') throw new Error('未知的实用单词分类');
  const url = new URL('/learning/words/practical_16_v5/category_' + match[1] + '.json', window.location.origin);
  const res = await fetch(url.toString(), { cache: 'default', credentials: 'omit' });
  if (!res.ok) throw new Error('无法校验分类单词数据（HTTP ' + res.status + '）');
  return verifyWordRows(await res.json(), part);
}

type AudioArchiveEntry = { source: string; target: string };
function validateAudioFilenames(
  zip: any, part: PackPart, words: any[] | null, audioOnly: boolean,
): AudioArchiveEntry[] {
  const names = Object.keys(zip.files).filter(name => !zip.files[name].dir);
  if (names.length > MAX_ENTRIES) throw new Error('压缩包文件数量超出限制');
  const allowed = new Set(['words.json', 'audio_index.json', 'manifest.json']);
  const expected = words ? expectedClipNames(words) : null;
  const clips: AudioArchiveEntry[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (allowed.has(name)) continue;
    const target = normalizeR2AudioPath(name, audioOnly);
    const match = target && /^audio\/(words|examples)\/(\d+)(?:_ex(\d{2}))?\.mp3$/.exec(target);
    if (!target || !match || Number(match[2]) < part.min || Number(match[2]) > part.max) {
      throw new Error('压缩包包含意外的文件路径：' + name);
    }
    if (seen.has(target)) throw new Error('发现重复的录音：' + target);
    if (expected && !expected.has(target)) throw new Error('录音编号与单词数据不匹配：' + name);
    seen.add(target);
    clips.push({ source: name, target });
  }
  if (clips.length !== part.audio || (expected && clips.length !== expected.size)) {
    throw new Error('录音数量不符：应有 ' + part.audio + ' 条，实际 ' + clips.length + ' 条');
  }
  if (expected) for (const name of expected) {
    if (!seen.has(name)) throw new Error('缺少录音：' + name);
  }
  return clips.sort((a, b) => a.target.localeCompare(b.target));
}

/** Download on a real user gesture; never auto-download all learning levels. */
export async function installR2WordPack(
  packID: string,
  report: (progress: R2WordDownloadProgress) => void,
  signal: AbortSignal,
): Promise<void> {
  const pack = PACKS[packID];
  if (!pack) throw new Error('尚无此分类的 R2 音频包');
  if (await isR2WordPackInstalled(packID)) return;
  // Preserve completed parts and verified byte ranges across failed retries.
  try {
    const JSZip = await getZipDecoder();
    let totalFiles = 0;
    for (let index = 0; index < pack.parts.length; index += 1) {
      if (signal.aborted) throw new Error('下载已取消');
      const part = pack.parts[index];
      const update = (phase: R2WordDownloadProgress['phase'], completed: number, total: number) =>
        report({ phase, completed, total, part: index + 1, partCount: pack.parts.length });
      update('download', 0, 1);
      const legacyPart = HSK4_LEGACY_PARTS[packID];
      // Reuse previously saved HSK4 partial ZIP ranges from the combined installer.
      const chunkPack = legacyPart === undefined ? packID : 'hsk4_3_0';
      const chunkIndex = legacyPart === undefined ? index : legacyPart;
      const partKey = chunkPack + '|' + pack.version + '|' + chunkIndex + '|';
      const storedPart = await readRecord(PACK_STORE, packID + '|part|' + index);
      if (storedPart?.version === pack.version && storedPart?.complete === true) {
        const savedWords = pack.audioOnly || Boolean(await readRecord(WORD_STORE, packID + '|' + index));
        if (savedWords) {
          totalFiles += part.audio;
          update('save', part.audio, part.audio);
          continue;
        }
      }
      const buffer = await fetchZIP(r2WordPackURL(packID, index), chunkPack, chunkIndex, pack.version,
        signal, (bytes, total, resumedBytes, speed) => report({
          phase: 'download', completed: bytes, total, part: index + 1, partCount: pack.parts.length,
          resumedBytes, speedBytesPerSecond: speed,
        }));
      update('verify', 0, 1);
      try {
        await verifySHA256(buffer, part.sha256);
      } catch (error) {
        // Invalid cached ranges must not poison every later resume attempt.
        await clearDownloadParts(partKey).catch(() => undefined);
        throw error;
      }
      update('unzip', 0, 1);
      const zip = await JSZip.loadAsync(buffer, { checkCRC32: !(Array.isArray(part.sha256) ? part.sha256.some(Boolean) : Boolean(part.sha256)) });
      const words = pack.audioOnly
        ? await loadPracticalExpectedRows(packID, part)
        : verifyWordRows(JSON.parse(await zip.file('words.json')?.async('string') || 'null'), part);
      const names = validateAudioFilenames(zip, part, words, pack.audioOnly);
      if (!pack.audioOnly && words) await writeRecords(WORD_STORE, [{ key: packID + '|' + index, words }]);
      let pending: { key: string; blob: Blob }[] = [];
      for (let fileIndex = 0; fileIndex < names.length; fileIndex += 1) {
        if (signal.aborted) throw new Error('下载已取消');
        const entry = names[fileIndex];
        const file = zip.file(entry.source);
        if (!file || Number(file._data?.uncompressedSize || 0) > MAX_MP3_BYTES) throw new Error('单条录音超出限制');
        const bytes = new Uint8Array(await file.async('uint8array'));
        if (bytes.byteLength < 64 || bytes.byteLength > MAX_MP3_BYTES) throw new Error('录音文件大小异常：' + entry.source);
        if (!(bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)
          && !(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) throw new Error('录音不是 MP3：' + entry.source);
        pending.push({ key: packID + '|' + entry.target, blob: new Blob([bytes], { type: 'audio/mpeg' }) });
        if (pending.length >= AUDIO_BATCH || fileIndex === names.length - 1) {
          await writeRecords(AUDIO_STORE, pending);
          pending = [];
          update('save', fileIndex + 1, names.length);
        }
      }
      totalFiles += names.length;
      await writeRecords(PACK_STORE, [{ key: packID + '|part|' + index, version: pack.version, complete: true }]);
      await clearDownloadParts(partKey);
    }
    await writeRecords(PACK_STORE, [{ key: packID, version: pack.version, complete: true,
      parts: pack.parts.length, files: totalFiles, installedAt: Date.now() }]);
    // A browser can evict IndexedDB under storage pressure. The next entry checks the marker again.
    if (navigator.storage?.persist) void navigator.storage.persist().catch(() => undefined);
  } catch (error) {
    // Do not remove valid chunks or completed HSK4 part 1 on pause/network errors.
    throw error;
  }
}