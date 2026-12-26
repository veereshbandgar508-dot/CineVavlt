import { SCHEMA_LIMITS } from '../types';

export function isValidMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length < SCHEMA_LIMITS.url.min || trimmed.length > SCHEMA_LIMITS.url.max) {
    return false;
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/src/assets/images/')
  );
}

export function isValidThumbnailUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length < 1 || trimmed.length > SCHEMA_LIMITS.qrCodeUrl.max) {
    return false;
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/src/assets/images/') ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  );
}

export function isValidTrailerUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length < SCHEMA_LIMITS.trailerUrl.min || trimmed.length > SCHEMA_LIMITS.trailerUrl.max) {
    return false;
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/src/assets/images/') ||
    /^data:video\/(mp4|webm|quicktime|x-matroska);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  );
}

export function isValidQrCodeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.length < 1 || trimmed.length > SCHEMA_LIMITS.qrCodeUrl.max) {
    return false;
  }
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  );
}

export function isValidUtr(utr: string): boolean {
  const trimmed = utr.trim();
  return (
    trimmed.length >= SCHEMA_LIMITS.utr.min &&
    trimmed.length <= SCHEMA_LIMITS.utr.max &&
    SCHEMA_LIMITS.utr.pattern.test(trimmed)
  );
}

export function isValidUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  return (
    trimmed.length >= SCHEMA_LIMITS.upiId.min &&
    trimmed.length <= SCHEMA_LIMITS.upiId.max &&
    SCHEMA_LIMITS.upiId.pattern.test(trimmed)
  );
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return (
    trimmed.length >= SCHEMA_LIMITS.email.min &&
    trimmed.length <= SCHEMA_LIMITS.email.max &&
    SCHEMA_LIMITS.email.pattern.test(trimmed)
  );
}

export function slugifyMovieId(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base || 'clip'}-${suffix}`;
}

export function buildUpiParams(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    am: String(Number(params.amount)),
    cu: 'INR',
    tn: params.note.slice(0, 60),
  });
  return query.toString();
}

export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  return `upi://pay?${buildUpiParams(params)}`;
}

export function buildAppDeepLinks(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}) {
  const qs = buildUpiParams(params);
  return {
    generic: `upi://pay?${qs}`,
    phonepe: `phonepe://pay?${qs}`,
    gpay: `tez://upi/pay?${qs}`,
    paytm: `paytmmp://pay?${qs}`,
  };
}

export function parseYouTubeEmbedUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return id ? `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1` : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const id = parsed.searchParams.get('v');
        return id ? `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1` : null;
      }
      if (parsed.pathname.startsWith('/embed/')) {
        return url.trim();
      }
      if (parsed.pathname.startsWith('/shorts/')) {
        const id = parsed.pathname.split('/')[2];
        return id ? `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1` : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function parseGoogleDriveEmbedUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'drive.google.com') return null;
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch?.[1]) {
      return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
    }
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) {
      return `https://drive.google.com/file/d/${idParam}/preview`;
    }
  } catch {
    return null;
  }
  return null;
}

const DIRECT_VIDEO_PATH_PATTERN = /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i;

export function isExternalHostingLink(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (parseYouTubeEmbedUrl(trimmed)) return false;
  if (DIRECT_VIDEO_PATH_PATTERN.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    // Firebase Storage download URLs point directly to video blobs
    if (host.includes('firebasestorage.googleapis.com') || host.includes('firebasestorage.app')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function openExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url.trim();
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${parseFloat(gb.toFixed(2))} GB`;
  }
  return `${Math.round(mb) >= 100 ? Math.round(mb) : parseFloat(mb.toFixed(1))} MB`;
}

export function formatTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(ts.toDate());
  } catch {
    return 'Just now';
  }
}

export function compressImageFileToDataUrl(
  file: File,
  maxDim = 640,
  maxLength: number = SCHEMA_LIMITS.qrCodeUrl.max,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a PNG, JPG, or WebP image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas unavailable.'));
          return;
        }
        ctx.fillStyle = '#0F1117';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (dataUrl.length > maxLength) dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (dataUrl.length > maxLength) dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        if (dataUrl.length > maxLength) {
          reject(new Error('Image is still too large. Please upload a smaller cropped image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('Could not decode that image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function normalizeVideoMimeForDataUrl(rawType: string, fileName = ''): string {
  const clean = (rawType || '').split(';')[0].trim().toLowerCase();
  if (
    clean === 'video/mp4' ||
    clean === 'video/webm' ||
    clean === 'video/quicktime' ||
    clean === 'video/x-matroska'
  ) {
    return clean;
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  return 'video/mp4';
}

function blobToCleanVideoDataUrl(blob: Blob, mimeOverride: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode preview clip.'));
        return;
      }
      const base64Body = result.slice(commaIdx + 1);
      resolve(`data:${mimeOverride};base64,${base64Body}`);
    };
    reader.onerror = () => reject(new Error('Failed to read selected preview video.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Encodes a short preview clip directly into a compact base64 data URL
 * WITHOUT destructive re-compression so original crisp video quality and
 * 100% of the original audio/sound track are preserved untouched.
 * Clips larger than ~580 KB should use a direct preview video URL or
 * Google Drive preview link so they never get blurred or muted.
 */
export async function compressPreviewClipToDataUrl(
  file: File,
  options?: {
    maxSeconds?: number;
    maxDataUrlLen?: number;
    onProgress?: (pct: number) => void;
  },
): Promise<string> {
  const maxDataUrlLen = options?.maxDataUrlLen ?? SCHEMA_LIMITS.trailerUrl.max;
  const onProgress = options?.onProgress;

  onProgress?.(25);
  const mime = normalizeVideoMimeForDataUrl(file.type, file.name);
  const dataUrl = await blobToCleanVideoDataUrl(file, mime);
  onProgress?.(100);

  if (dataUrl.length <= maxDataUrlLen) {
    return dataUrl;
  }

  throw new Error(
    `This clip is ${formatBytes(file.size)} (over the 580 KB crisp direct-save limit). To keep original HD quality and full sound without blur, paste a direct preview video link (.mp4) or Google Drive preview link below.`,
  );
}
