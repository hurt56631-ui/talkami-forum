/**
 * Desktop-only word reader backgrounds.
 * Both the preset and an optional locally uploaded image are browser preferences:
 * nothing is uploaded to a server, R2, or GitHub.
 */
export const WORD_DESKTOP_BACKGROUND_KEY = 'talkami_word_desktop_background_v1';
export const WORD_DESKTOP_BACKGROUND_IMAGE_KEY = 'talkami_word_desktop_background_image_v1';

export const WORD_DESKTOP_BACKGROUND_OPTIONS = [
  { id: 'sage', zh: '雾绿', my: 'အစိမ်းဖျော့', color: '#e9f0eb' },
  { id: 'paper', zh: '奶油白', my: 'ခရင်မ်ဖြူ', color: '#f6f3eb' },
  { id: 'blue', zh: '雾蓝', my: 'အပြာဖျော့', color: '#e8eef5' },
  { id: 'sand', zh: '暖沙色', my: 'သဲနုရောင်', color: '#efe8de' },
  { id: 'pink', zh: '淡粉', my: 'ပန်းနု', color: '#f4ebee' },
  { id: 'night', zh: '深灰蓝', my: 'အပြာမီးခိုးရင့်', color: '#344453' },
] as const;

export type WordDesktopBackgroundPreset = typeof WORD_DESKTOP_BACKGROUND_OPTIONS[number]['id'];
export type WordDesktopBackgroundChoice = WordDesktopBackgroundPreset | 'custom';

export function readWordDesktopBackgroundImage(): string {
  try {
    const saved = localStorage.getItem(WORD_DESKTOP_BACKGROUND_IMAGE_KEY) || '';
    return /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(saved)
      && saved.length < 1500000 ? saved : '';
  } catch (_) {
    return '';
  }
}

export function readWordDesktopBackgroundChoice(): WordDesktopBackgroundChoice {
  try {
    const saved = localStorage.getItem(WORD_DESKTOP_BACKGROUND_KEY);
    if (saved === 'custom') return readWordDesktopBackgroundImage() ? 'custom' : 'sage';
    if (WORD_DESKTOP_BACKGROUND_OPTIONS.some(option => option.id === saved)) {
      return saved as WordDesktopBackgroundPreset;
    }
  } catch (_) {
    // Storage may be disabled by a privacy setting.
  }
  return 'sage';
}

export function wordDesktopBackgroundColor(choice: WordDesktopBackgroundChoice): string {
  return WORD_DESKTOP_BACKGROUND_OPTIONS.find(option => option.id === choice)?.color || '#e9f0eb';
}

/** Re-encode a local picture at a reasonable size for browser-only storage. */
export async function prepareWordDesktopBackgroundImage(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= 0 || file.size > 12 * 1024 * 1024) {
    throw new Error('请选择不超过 12MB 的 JPG、PNG 或 WebP 图片');
  }
  const objectURL = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error('图片无法读取，请换一张图片'));
      node.src = objectURL;
    });
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!width || !height || width * height > 36000000) {
      throw new Error('图片尺寸过大，请换一张较小的图片');
    }
    const scale = Math.min(1, 1600 / width, 1000 / height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器不支持图片处理，请使用预设背景');
    context.fillStyle = '#e9f0eb';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    let encoded = canvas.toDataURL('image/webp', 0.72);
    if (!encoded.startsWith('data:image/webp;')) encoded = canvas.toDataURL('image/jpeg', 0.72);
    if (encoded.length > 1400000) encoded = canvas.toDataURL('image/jpeg', 0.52);
    if (encoded.length > 1400000) throw new Error('处理后的图片仍然过大，请换一张图片');
    return encoded;
  } finally {
    URL.revokeObjectURL(objectURL);
  }
}
