const PINYIN_PRO_VERSION = '3.29.3';
const PINYIN_PRO_URLS = [
  `https://cdn.jsdelivr.net/npm/pinyin-pro@${PINYIN_PRO_VERSION}/dist/index.js`,
  `https://unpkg.com/pinyin-pro@${PINYIN_PRO_VERSION}/dist/index.js`,
];

const PINYIN_PUNCTUATION = /\s+([，。！？；：、,.!?;:])/g;
const OPENING_PUNCTUATION = /([（【《“‘])\s+/g;
const CLOSING_PUNCTUATION = /\s+([）】》”’])/g;

let loaderPromise: Promise<any> | null = null;

function getPinyinPro(): any {
  return (window as any)?.pinyinPro || null;
}

function injectScript(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const selector = `script[data-talkami-pinyin-pro="${url}"]`;
    const existing = document.querySelector<HTMLScriptElement>(selector);
    const script = existing || document.createElement('script');
    const available = getPinyinPro();
    if (available?.pinyin) {
      resolve(available);
      return;
    }

    let settled = false;
    let timeout = 0;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (error) {
        // A failed/stalled tag must not make subsequent retries wait forever on
        // an 'error' event that has already fired.
        script.remove();
        reject(error);
        return;
      }
      resolve(getPinyinPro());
    };
    const onLoad = () => {
      if (getPinyinPro()?.pinyin) finish();
      else finish(new Error('pinyin-pro global missing'));
    };
    const onError = () => finish(new Error('pinyin-pro load failed'));
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    timeout = window.setTimeout(() => finish(new Error('pinyin-pro load timeout')), 7000);

    if (!existing) {
      script.src = url;
      script.async = true;
      script.dataset.talkamiPinyinPro = url;
      document.head.appendChild(script);
    }
  });
}

async function loadPinyinPro(): Promise<any> {
  const existing = getPinyinPro();
  if (existing?.pinyin) return existing;
  if (loaderPromise) return loaderPromise;

  loaderPromise = (async () => {
    let lastError: unknown = null;
    for (const url of PINYIN_PRO_URLS) {
      try {
        return await injectScript(url);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('pinyin-pro unavailable');
  })().catch((error) => {
    loaderPromise = null;
    throw error;
  });

  return loaderPromise;
}

export function prewarmChinesePinyin(): void {
  void loadPinyinPro().catch(() => undefined);
}

export async function generateChinesePinyin(value: string): Promise<string> {
  const source = String(value || '').trim();
  if (!source) return '';

  try {
    const api = await loadPinyinPro();
    const generated = api.pinyin(source, {
      type: 'string',
      toneType: 'symbol',
      toneSandhi: true,
    });

    return String(generated || '')
      .replace(PINYIN_PUNCTUATION, '$1')
      .replace(OPENING_PUNCTUATION, '$1')
      .replace(CLOSING_PUNCTUATION, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  } catch (_) {
    return '';
  }
}
