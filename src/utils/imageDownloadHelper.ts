import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { getEffectivePermanentApiUrl } from './apiUrl';

/**
 * Resolves a stored media key or relative `/api/media/...` path to a working URL
 * across AI Studio preview, Capacitor Android WebView, and production Worker.
 */
export function resolveMediaAssetUrl(rawUrlOrKey: string): string {
  const clean = String(rawUrlOrKey || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean) || clean.startsWith('data:') || clean.startsWith('blob:')) {
    return clean;
  }
  const relPath = clean.startsWith('/api/media/')
    ? clean
    : `/api/media/${clean.replace(/^\/+/, '')}`;

  if (typeof window !== 'undefined') {
    const host = (window.location.hostname || '').toLowerCase();
    if (host.endsWith('.workers.dev')) {
      return relPath;
    }
  }
  return `${getEffectivePermanentApiUrl().replace(/\/+$/, '')}${relPath}`;
}

function sanitizeDownloadFilename(rawName?: string, mimeType?: string): string {
  const extFromMime = (mime?: string): string => {
    const m = String(mime || '').toLowerCase();
    if (m.includes('png')) return 'png';
    if (m.includes('webp')) return 'webp';
    if (m.includes('gif')) return 'gif';
    return 'jpg';
  };
  const fallbackExt = extFromMime(mimeType);
  const cleaned = String(rawName || 'otakuhub_image')
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  const base = cleaned || 'otakuhub_image';
  const ts = Date.now().toString().slice(-6);
  if (/\.(?:jpg|jpeg|png|webp|gif)$/i.test(base)) {
    return base;
  }
  return `${base}_${ts}.${fallbackExt}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read image data'));
    reader.readAsDataURL(blob);
  });
}

async function fetchImageAsBlob(url: string): Promise<Blob> {
  const resolved = resolveMediaAssetUrl(url);
  const candidates: string[] = [resolved];
  if (/^https?:\/\//i.test(resolved) && !resolved.includes('/api/manga/image-proxy') && !resolved.includes('/api/media/')) {
    const proxyPath = `/api/manga/image-proxy?url=${encodeURIComponent(resolved)}`;
    candidates.push(proxyPath);
    const workerBase = getEffectivePermanentApiUrl().replace(/\/+$/, '');
    if (workerBase && !resolved.startsWith(workerBase)) {
      candidates.push(`${workerBase}${proxyPath}`);
    }
  }

  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, { mode: 'cors', credentials: 'omit' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0 && !String(blob.type || '').includes('text/html')) {
          return blob;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  // Fallback via Image + canvas (handles some CDN responses cleanly when CORS allows anonymous reads)
  const canvasBlob = await new Promise<Blob | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 1;
        canvas.height = img.naturalHeight || img.height || 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = resolved;
  });

  if (canvasBlob && canvasBlob.size > 0) return canvasBlob;
  throw new Error('تعذر تحميل بيانات الصورة للحفظ.');
}

export interface DownloadImageResult {
  ok: boolean;
  fileName?: string;
  locationLabel?: string;
  error?: string;
}

/**
 * Downloads an image directly inside the Android APK (via Capacitor Filesystem)
 * or inside the web browser (via Blob + anchor download) without navigating away.
 */
export async function downloadImageInApp(
  imageUrl: string,
  suggestedName?: string,
): Promise<DownloadImageResult> {
  const resolved = resolveMediaAssetUrl(imageUrl);
  if (!resolved) {
    return { ok: false, error: 'رابط الصورة غير صالح.' };
  }

  try {
    const blob = await fetchImageAsBlob(resolved);
    const fileName = sanitizeDownloadFilename(suggestedName, blob.type);

    if (Capacitor.isNativePlatform()) {
      const base64Data = await blobToBase64(blob);
      const savePath = `OtakuHub/${fileName}`;
      try {
        await Filesystem.writeFile({
          path: savePath,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });
        return {
          ok: true,
          fileName,
          locationLabel: `تم حفظ الصورة في المستندات (${savePath})`,
        };
      } catch {
        await Filesystem.writeFile({
          path: savePath,
          data: base64Data,
          directory: Directory.Data,
          recursive: true,
        });
        return {
          ok: true,
          fileName,
          locationLabel: `تم حفظ الصورة داخل التطبيق (${fileName})`,
        };
      }
    }

    // Web browser in-page Blob download (never opens external tabs or leaves app)
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objectUrl);
    }, 1500);

    return {
      ok: true,
      fileName,
      locationLabel: 'تم تنزيل الصورة بنجاح',
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'تعذر تنزيل الصورة حالياً.',
    };
  }
}
