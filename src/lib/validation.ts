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
  return SCHEMA_LIMITS.utr.pattern.test(utr.trim());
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

export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    am: params.amount.toFixed(2),
    cu: 'INR',
    tn: params.note.slice(0, 60),
  });
  return `upi://pay?${query.toString()}`;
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

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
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
