import type { LearningCatalogNode, LearningWord } from './TelegramLearningContent';

/** Desktop import preserves the incoming numeric word IDs and string example IDs
 * verbatim. Nothing is renumbered, synthesized or uploaded. */
export type DesktopImportedWordPack = { node: LearningCatalogNode; words: LearningWord[] };
export const LEGACY_WORD_IMPORTS_KEY = 'talkami_tg_word_imported_packs_v1';
const DATABASE = 'talkami-desktop-word-imports-v1';
const DB_VERSION = 1;
const PACKS = 'packs';
const AUDIO = 'audio';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('此浏览器不支持离线存储')); return; }
    const request = indexedDB.open(DATABASE, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PACKS)) db.createObjectStore(PACKS, { keyPath: 'node.id' });
      if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法打开离线存储'));
  });
}
async function getAllPacks(): Promise<DesktopImportedWordPack[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(PACKS, 'readonly').objectStore(PACKS).getAll();
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
function legacyImportedPacks(): DesktopImportedWordPack[] {
  try {
    const data = JSON.parse(localStorage.getItem(LEGACY_WORD_IMPORTS_KEY) || '[]');
    return Array.isArray(data) ? data.filter(p => p?.node?.id && Array.isArray(p.words)) : [];
  } catch (_) { return []; }
}
export function readInitialImportedWordPacks(): DesktopImportedWordPack[] {
  return legacyImportedPacks();
}
export async function loadDesktopImportedWordPacks(): Promise<DesktopImportedWordPack[]> {
  const merged = new Map<string, DesktopImportedWordPack>();
  for (const pack of legacyImportedPacks()) merged.set(String(pack.node.id), pack);
  try {
    for (const pack of await getAllPacks()) {
      if (pack?.node?.id && Array.isArray(pack.words)) merged.set(String(pack.node.id), pack);
    }
  } catch (_) { /* Existing localStorage data remain readable without IndexedDB. */ }
  return Array.from(merged.values());
}

function makePackID(name: string): string {
  const base = name.replace(/\.json$/i, '').toLowerCase().replace(/[^\w\u3400-\u9fff]+/g, '_').slice(0, 80) || 'import';
  let hash = 2166136261;
  for (const character of name.toLowerCase()) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return 'local:' + base + '_' + (hash >>> 0).toString(16);
}
function validID(value: unknown): value is string | number {
  return typeof value === 'string' ? /^[a-zA-Z0-9_-]+$/.test(value) && value.length <= 96
    : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
export function parseDesktopWordJSON(raw: string, filename: string): DesktopImportedWordPack {
  if (!/\.json$/i.test(filename)) throw new Error('请选择 JSON 格式的单词文件');
  let data: any;
  try { data = JSON.parse(raw); }
  catch (_) { throw new Error('JSON 文件格式错误，请检查括号及逗号'); }
  const records: any[] = Array.isArray(data) ? data
    : Array.isArray(data?.words) ? data.words
      : Array.isArray(data?.items) ? data.items : [];
  if (!records.length || records.length > 20000) throw new Error('需要 1 至 20000 条单词数据');
  const wordIDs = new Set<string>();
  const normalized: LearningWord[] = [];
  for (const record of records) {
    if (!record || !validID(record.id) || typeof record.hanzi !== 'string'
      || !record.hanzi.trim() || record.hanzi.length > 80) {
      throw new Error('每条单词必须包含原始 id 与有效的 hanzi，不能自动编号');
    }
    const id = String(record.id);
    if (wordIDs.has(id)) throw new Error('单词 ID 重复：' + id);
    wordIDs.add(id);
    const examples = record.examples;
    if (examples != null && !Array.isArray(examples)) throw new Error(id + ' 的 examples 必须是数组');
    const exIDs = new Set<string>();
    for (const example of examples || []) {
      if (!example || typeof example.hanzi !== 'string') throw new Error(id + ' 的例句缺少 hanzi');
      if (example.id != null && (!validID(example.id) || exIDs.has(String(example.id)))) {
        throw new Error(id + ' 的例句 ID 无效或重复');
      }
      if (example.id != null) exIDs.add(String(example.id));
    }
    // Preserve id, example.id, collocation_ids, category_id, and every original field.
    normalized.push({ ...record, hanzi: record.hanzi.trim() } as LearningWord);
  }
  const label = filename.replace(/\.json$/i, '');
  return {
    node: { id: makePackID(filename), title: typeof data?.title === 'string' ? data.title.slice(0, 100) : label,
      item_count: normalized.length, level: 'local' } as LearningCatalogNode,
    words: normalized,
  };
}
export async function saveDesktopImportedWordPack(pack: DesktopImportedWordPack): Promise<void> {
  try {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PACKS, 'readwrite');
        tx.objectStore(PACKS).put(pack);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('保存失败'));
        tx.onabort = () => reject(tx.error || new Error('保存被取消'));
      });
    } finally { db.close(); }
  } catch (error) {
    // Only use the legacy fallback if IndexedDB is not available. Large packs
    // should show a quota error rather than silently truncating words/IDs.
    if (typeof indexedDB !== 'undefined') throw error;
    const existing = legacyImportedPacks().filter(item => item.node.id !== pack.node.id);
    try { localStorage.setItem(LEGACY_WORD_IMPORTS_KEY, JSON.stringify([...existing, pack])); }
    catch (_) { throw new Error('存储空间不足，请用最新版 Chrome 浏览器导入'); }
  }
}
export async function readDesktopImportedAudio(
  packID: string, wordID: string | number, kind: 'word' | 'collocation' | 'example', clipID?: string,
): Promise<Blob | null> {
  const id = String(wordID);
  const name = kind === 'word' ? id : String(clipID || '');
  if (kind === 'collocation' || !/^\d+$/.test(id) || (kind === 'example' && !new RegExp('^' + id + '_ex\\d{2}$').test(name))) return null;
  try {
    const db = await openDatabase();
    try {
      return await new Promise(resolve => {
        const request = db.transaction(AUDIO, 'readonly').objectStore(AUDIO).get(packID + '|' + name);
        request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
        request.onerror = () => resolve(null);
      });
    } finally { db.close(); }
  } catch (_) { return null; }
}
let zipLibraryPromise: Promise<any> | null = null;
function loadZipLibrary(): Promise<any> {
  if ((window as any).JSZip) return Promise.resolve((window as any).JSZip);
  if (!zipLibraryPromise) zipLibraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = (process.env.PUBLIC_URL || '').replace(/\/$/, '') + '/vendor/jszip-3.10.1.min.js';
    script.async = true;
    script.onload = () => (window as any).JSZip ? resolve((window as any).JSZip) : reject(new Error('ZIP 解压库加载失败'));
    script.onerror = () => reject(new Error('ZIP 解压库加载失败'));
    document.head.appendChild(script);
  }).catch(e => { zipLibraryPromise = null; throw e; });
  return zipLibraryPromise;
}
/** ZIP filenames must be exact original IDs: 1000655.mp3, 1000655_ex01.mp3. */
export async function importDesktopWordAudioZip(
  file: File, pack: DesktopImportedWordPack,
): Promise<number> {
  if (!/\.zip$/i.test(file.name) || file.size > 250 * 1024 * 1024) throw new Error('请选择小于 250MB 的 MP3 ZIP');
  const JSZip = await loadZipLibrary();
  const zip = await JSZip.loadAsync(file);
  const wanted = new Set<string>();
  for (const word of pack.words) {
    const id = String(word.id);
    if (!/^\d+$/.test(id)) continue;
    wanted.add(id);
    for (const example of word.examples || []) {
      const eid = String(example.id || '');
      if (new RegExp('^' + id + '_ex\\d{2}$').test(eid)) wanted.add(eid);
    }
  }
  const names = Object.keys(zip.files).filter(p => !zip.files[p].dir);
  if (names.length > 25000) throw new Error('ZIP 文件数量过多');
  const clips = names.map(name => {
    const id = name.split('/').pop()?.replace(/\.mp3$/i, '') || '';
    return { name, id };
  }).filter(item => /\.mp3$/i.test(item.name) && wanted.has(item.id));
  if (!clips.length) throw new Error('ZIP 内没有匹配的 ID.mp3 或 ID_ex01.mp3 文件');
  const db = await openDatabase();
  let count = 0;
  try {
    for (const clip of clips) {
      const blob = await zip.files[clip.name].async('blob');
      if (!blob.size || blob.size > 15 * 1024 * 1024) continue;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(AUDIO, 'readwrite');
        tx.objectStore(AUDIO).put(blob, String(pack.node.id) + '|' + clip.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('MP3 存储失败'));
      });
      count += 1;
    }
  } finally { db.close(); }
  return count;
}
