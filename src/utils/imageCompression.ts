export interface CompressedImageResult {
  file: File;
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

const ALLOWED_INPUT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_RAW_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB before local compression
const MAX_DIMENSION = 1280;
const TARGET_MAX_BYTES = 420 * 1024; // 420 KB target after compression
const HARD_MAX_BYTES = 1_600_000; // 1.6 MB hard cap before upload

function formatKb(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export { formatKb as formatImageSize };

export function validateImageFileOnly(file: File): string | null {
  if (!file) return 'لم يتم اختيار ملف.';
  const mime = String(file.type || '').toLowerCase();
  if (!mime.startsWith('image/') || !ALLOWED_INPUT_TYPES.has(mime)) {
    return 'يُسمح فقط بإرفاق صور (JPG أو PNG أو WebP). لا يُقبل الفيديو أو الملفات الأخرى.';
  }
  if (file.size <= 0) return 'ملف الصورة فارغ.';
  if (file.size > MAX_RAW_INPUT_BYTES) {
    return 'حجم الصورة الأصلية كبير جداً (الحد الأقصى 20 ميجابايت قبل الضغط).';
  }
  return null;
}

function loadImageElement(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر قراءة الصورة، تأكد أن الملف صورة صالحة.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mime, quality);
  });
}

/**
 * Strictly validates that the file is a supported raster image (JPG/PNG/WebP),
 * downscales locally to <= 1280px longest edge, and re-encodes as WebP (or JPEG fallback)
 * stepping down quality until compact enough for fast R2 uploads.
 */
export async function compressCommunityImage(file: File): Promise<CompressedImageResult> {
  const err = validateImageFileOnly(file);
  if (err) throw new Error(err);

  const { img, objectUrl } = await loadImageElement(file);
  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      throw new Error('أبعاد الصورة غير صالحة.');
    }

    let targetW = natW;
    let targetH = natH;
    const longest = Math.max(natW, natH);
    if (longest > MAX_DIMENSION) {
      const ratio = MAX_DIMENSION / longest;
      targetW = Math.max(1, Math.round(natW * ratio));
      targetH = Math.max(1, Math.round(natH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح لا يدعم ضغط الصور محلياً.');

    // Fill soft white backdrop if transparent PNG falls back to JPEG
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for best compression-to-quality ratio
    let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
    let bestBlob = await canvasToBlob(canvas, 'image/webp', 0.8);
    if (!bestBlob || bestBlob.type !== 'image/webp') {
      mimeType = 'image/jpeg';
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.globalCompositeOperation = 'source-over';
      bestBlob = await canvasToBlob(canvas, 'image/jpeg', 0.8);
    }

    if (!bestBlob) throw new Error('فشل ضغط الصورة محلياً.');

    const qualities = [0.72, 0.62, 0.52, 0.42];
    for (const q of qualities) {
      if (bestBlob.size <= TARGET_MAX_BYTES) break;
      const next = await canvasToBlob(canvas, mimeType, q);
      if (next && next.size < bestBlob.size) {
        bestBlob = next;
      }
    }

    // One more dimension step if still above target on very noisy images
    if (bestBlob.size > TARGET_MAX_BYTES && Math.max(targetW, targetH) > 960) {
      const scale2 = 960 / Math.max(targetW, targetH);
      const c2 = document.createElement('canvas');
      c2.width = Math.max(1, Math.round(targetW * scale2));
      c2.height = Math.max(1, Math.round(targetH * scale2));
      const ctx2 = c2.getContext('2d');
      if (ctx2) {
        if (mimeType === 'image/jpeg') {
          ctx2.fillStyle = '#ffffff';
          ctx2.fillRect(0, 0, c2.width, c2.height);
        }
        ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
        const shrunk = await canvasToBlob(c2, mimeType, 0.7);
        if (shrunk && shrunk.size < bestBlob.size) {
          bestBlob = shrunk;
          targetW = c2.width;
          targetH = c2.height;
        }
      }
    }

    if (bestBlob.size > HARD_MAX_BYTES) {
      throw new Error('حجم الصورة بعد الضغط ما زال كبيراً. جرّب صورة أصغر.');
    }

    const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'post';
    const compressedFile = new File([bestBlob], `${baseName}.${ext}`, {
      type: mimeType,
      lastModified: Date.now(),
    });
    const previewUrl = URL.createObjectURL(bestBlob);

    return {
      file: compressedFile,
      blob: bestBlob,
      previewUrl,
      width: targetW,
      height: targetH,
      originalBytes: file.size,
      compressedBytes: bestBlob.size,
      mimeType,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
