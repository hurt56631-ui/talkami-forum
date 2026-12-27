export type TelegramTTSProtocol = 'libretts-get' | 'json-post';
export type TelegramTTSAuthMode = 'bearer' | 'x-api-key' | 'custom-header';

export type TelegramTTSConfig = {
  endpoint: string;
  apiKey: string;
  voice: string;
  rate: number;
  pitch: number;
  protocol: TelegramTTSProtocol;
  authMode: TelegramTTSAuthMode;
  authHeader: string;
  authPrefix: string;
};

export const DEFAULT_CHINESE_TTS_VOICE = 'zh-CN-Maroonallegro:DragonHDOmniLatestNeural';
/** The AI tutor speaks both Chinese examples and Myanmar explanation with one Omni narrator. */
export const DEFAULT_AI_TEACHER_TTS_VOICE = 'zh-CN-Xiaoyue:DragonHDOmniLatestNeural';

const KEY = 'talkami_tts_config_v1';

export const defaultTTSConfig: TelegramTTSConfig = {
  endpoint: '',
  apiKey: '',
  voice: '',
  rate: 1,
  pitch: 0,
  protocol: 'libretts-get',
  authMode: 'bearer',
  authHeader: 'Authorization',
  authPrefix: 'Bearer ',
};

function safeHeaderName(value: unknown): string {
  const header = String(value || '').trim();
  return /^[A-Za-z0-9-]{1,80}$/.test(header) ? header : 'Authorization';
}

export function normalizeTTSConfig(value: Partial<TelegramTTSConfig>): TelegramTTSConfig {
  const protocol: TelegramTTSProtocol = value.protocol === 'json-post' ? 'json-post' : 'libretts-get';
  const authMode: TelegramTTSAuthMode = value.authMode === 'x-api-key'
    ? 'x-api-key'
    : value.authMode === 'custom-header'
      ? 'custom-header'
      : 'bearer';

  return {
    endpoint: String(value.endpoint || '').trim(),
    apiKey: String(value.apiKey || '').trim(),
    voice: String(value.voice || '').trim(),
    rate: Number.isFinite(Number(value.rate)) ? Math.max(0.5, Math.min(1.5, Number(value.rate))) : 1,
    pitch: Number.isFinite(Number(value.pitch)) ? Math.max(-50, Math.min(50, Number(value.pitch))) : 0,
    protocol,
    authMode,
    authHeader: authMode === 'x-api-key'
      ? 'x-api-key'
      : authMode === 'bearer'
        ? 'Authorization'
        : safeHeaderName(value.authHeader),
    authPrefix: authMode === 'bearer'
      ? 'Bearer '
      : authMode === 'x-api-key'
        ? ''
        : String(value.authPrefix || ''),
  };
}

export function loadTTSConfig(): TelegramTTSConfig {
  try {
    return normalizeTTSConfig(JSON.parse(window.localStorage.getItem(KEY) || '{}'));
  } catch (_) {
    return { ...defaultTTSConfig };
  }
}

export function saveTTSConfig(value: Partial<TelegramTTSConfig>): TelegramTTSConfig {
  const config = normalizeTTSConfig(value);
  if (config.endpoint) {
    const url = new URL(config.endpoint, window.location.origin);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('请填写 HTTPS 接口地址，不要在地址中放密钥 / HTTPS URL only; no credentials or query parameters.');
    }
  }
  window.localStorage.setItem(KEY, JSON.stringify(config));
  return config;
}

export function ttsAuthHeaders(config: TelegramTTSConfig): Record<string, string> {
  if (!config.apiKey) return {};
  return { [config.authHeader]: `${config.authPrefix}${config.apiKey}` };
}
