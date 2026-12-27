/**
 * Device-local, bounded diagnostics for recorded HSK vocabulary playback.
 * No transcript, API keys, user IDs, or remote telemetry. Logs can be copied
 * by the learner from Word Settings and are never sent automatically.
 */
export type WordAudioLogEntry = {
  at: string;
  stage: string;
  detail: string;
  elapsedMs?: number;
};
const KEY = 'talkami_word_audio_timing_log_v1';
const MAX_ENTRIES = 90;
let memory: WordAudioLogEntry[] | null = null;
const listeners = new Set<() => void>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistence() {
  if (persistTimer !== null) return;
  // Avoid synchronous localStorage writes in the critical audio-start path.
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try { localStorage.setItem(KEY, JSON.stringify(load())); } catch (_) { /* optional storage */ }
  }, 250);
}
function load(): WordAudioLogEntry[] {
  if (memory) return memory;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    memory = Array.isArray(raw) ? raw.filter(
      (entry: any) => typeof entry?.at === 'string' && typeof entry?.stage === 'string'
    ).slice(-MAX_ENTRIES) : [];
  } catch (_) { memory = []; }
  return memory;
}
export function readWordAudioLogs(): WordAudioLogEntry[] {
  return [...load()];
}
function publish() {
  for (const listener of listeners) {
    try { listener(); } catch (_) { /* Diagnostics cannot break playback. */ }
  }
}
export function subscribeWordAudioLogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function recordWordAudioLog(stage: string, detail = '', elapsedMs?: number): void {
  const entry: WordAudioLogEntry = {
    at: new Date().toISOString(),
    stage: String(stage).slice(0, 70),
    detail: String(detail).slice(0, 180),
  };
  if (Number.isFinite(elapsedMs)) entry.elapsedMs = Math.max(0, Math.round(elapsedMs as number));
  const list = load();
  list.push(entry);
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
  schedulePersistence();
  publish();
}
export function clearWordAudioLogs(): void {
  memory = [];
  if (persistTimer !== null) { clearTimeout(persistTimer); persistTimer = null; }
  try { localStorage.removeItem(KEY); } catch (_) { /* optional storage */ }
  publish();
}
export function formatWordAudioLogs(): string {
  const lines = readWordAudioLogs().map(entry =>
    '[' + entry.at.replace('T', ' ').replace('Z', ' UTC') + '] ' +
    entry.stage + (entry.elapsedMs == null ? '' : ' +' + entry.elapsedMs + 'ms') +
    (entry.detail ? ' | ' + entry.detail : '')
  );
  return 'Talkami HSK 单词录音诊断（只保存在本设备）\n' +
    '记录数：' + lines.length + '\n' + lines.join('\n');
}
