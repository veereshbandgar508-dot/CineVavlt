import { Timestamp } from 'firebase/firestore';

export const ADMIN_EMAIL = 'veereshbandgar508@gmail.com';
export const DEFAULT_PRICE_INR = 239;
export const DEFAULT_UPI_ID = 'veereshbandgar@okaxis';
export const DEFAULT_PAYEE_NAME = 'Star Movies';
export const PREVIEW_LIMIT_SECONDS = 15;
export const TRUST_BANNER_TEXT =
  'Watch 15-second preview, buy & watch full high-quality movie and download. 100% Real & Genuine — Not a Scam! Once purchased, your movie unlocks in just 2 seconds for instant watching and downloading.';

// Constraints synchronized verbatim with firebase-blueprint.json
export const SCHEMA_LIMITS = {
  id: { max: 128, pattern: /^[a-zA-Z0-9_-]+$/ },
  title: { min: 1, max: 120 },
  synopsis: { min: 1, max: 800 },
  genre: { min: 1, max: 40 },
  duration: { min: 1, max: 24 },
  url: { min: 1, max: 500 },
  resolution: { min: 1, max: 32 },
  fileSize: { min: 1, max: 32 },
  displayName: { min: 1, max: 100 },
  email: { min: 3, max: 254, pattern: /^[^@\s]+@[^@\s]+\.[^@\s]+$/ },
  utr: { min: 6, max: 64, pattern: /^[a-zA-Z0-9._@-]{6,64}$/ },
  payerUpiId: { max: 100 },
  upiId: {
    min: 3,
    max: 100,
    pattern: /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/,
  },
  payeeName: { min: 1, max: 80 },
  qrCodeUrl: { max: 300000 },
  thumbnailUploadMax: 180000,
  trailerUrl: { min: 1, max: 800000 },
  rejectionReason: { max: 300 },
  price: { min: 1, max: 100000 },
  releaseYear: { min: 1900, max: 2100 },
} as const;

export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type VideoAspectRatio = '16:9' | '9:16';
export type MovieLanguage = 'Hindi' | 'Kannada';

export interface Movie {
  id: string;
  title: string;
  synopsis: string;
  genre: string;
  language?: MovieLanguage;
  duration: string;
  releaseYear: number;
  thumbnailUrl: string;
  backdropUrl?: string;
  trailerUrl: string;
  price: number;
  aspectRatio?: VideoAspectRatio;
  soldCount?: number;
  featured: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  isPreviewOnly?: boolean;
}

export interface MovieStream {
  movieId: string;
  fullVideoUrl: string;
  downloadUrl: string;
  resolution: string;
  fileSize: string;
  updatedAt?: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UnlockedMovie {
  movieId: string;
  paymentRequestId: string;
  grantedBy: string;
  unlockedAt?: Timestamp | null;
}

export interface PaymentRequest {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  movieId: string;
  movieTitle: string;
  amount: number;
  utrNumber: string;
  payerUpiId?: string;
  upiId: string;
  status: PaymentStatus;
  autoUnlocked?: boolean;
  screenshotUrl?: string;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PaymentSettings {
  upiId: string;
  payeeName: string;
  qrCodeUrl?: string;
  logoUrl?: string;
  updatedAt?: Timestamp | null;
}

export interface PublicStats {
  totalUsers: number;
  totalSold: number;
  updatedAt?: Timestamp | null;
}

export type AppView = 'home' | 'watch' | 'library' | 'admin';

export interface MovieFormInput {
  id?: string;
  title: string;
  synopsis: string;
  genre: string;
  language: MovieLanguage;
  duration: string;
  releaseYear: number;
  thumbnailUrl: string;
  backdropUrl: string;
  trailerUrl: string;
  fullVideoUrl: string;
  downloadUrl: string;
  resolution: string;
  fileSize: string;
  price: number;
  aspectRatio: VideoAspectRatio;
  featured: boolean;
}
