// AUTO-GENERATED: run node scripts/generate_hsk_vocabulary_audio_index.js
// This index covers HSK vocabulary only, never the HSK interactive lessons.
const recordedKeys: ReadonlySet<string> = new Set<string>([]);
export function hasHSKVocabularyRecording(path: string): boolean { return recordedKeys.has(path); }
