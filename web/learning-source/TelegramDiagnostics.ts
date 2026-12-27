export type TelegramDiagnosticEntry = {
  ts: number;
  area: string;
  event: string;
  detail?: Record<string, string | number | boolean | null>;
};

const STORAGE_KEY = 'talkami_tg_diag_v1';
// Retain browser-exit history across tabs and a later reopening.
const MAX_ENTRIES = 240;

function safeDetail(detail?: Record<string, any>): Record<string, string | number | boolean | null> | undefined {
  if (!detail) return undefined;
  const out: Record<string, string | number | boolean | null> = {};
  Object.keys(detail).forEach((key) => {
    const lowered = key.toLowerCase();
    if (lowered.includes('token') || lowered.includes('key') || lowered.includes('secret') || lowered.includes('initdata') || lowered.includes('authorization')) return;
    const value = detail[key];
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = typeof value === 'string' ? value.slice(0, 180) : value;
    }
  });
  return Object.keys(out).length > 0 ? out : undefined;
}

export function readTelegramDiagnostics(): TelegramDiagnosticEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_ENTRIES) : [];
  } catch (_) {
    return [];
  }
}

export function addTelegramDiagnostic(area: string, event: string, detail?: Record<string, any>): void {
  try {
    const next = [
      ...readTelegramDiagnostics(),
      { ts: Date.now(), area: String(area || 'app').slice(0, 40), event: String(event || 'event').slice(0, 80), detail: safeDetail(detail) },
    ].slice(-MAX_ENTRIES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (_) {
    // Diagnostics must never affect the app flow.
  }
}

export function clearTelegramDiagnostics(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (_) {
    // Ignore storage restrictions in hardened WebViews.
  }
}

export function diagnosticsText(entries = readTelegramDiagnostics()): string {
  return entries.map((entry) => {
    const time = new Date(entry.ts).toISOString();
    const detail = entry.detail ? ` ${JSON.stringify(entry.detail)}` : '';
    return `${time} [${entry.area}] ${entry.event}${detail}`;
  }).join('\n');
}
