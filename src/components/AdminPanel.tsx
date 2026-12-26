import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable, type UploadTask } from 'firebase/storage';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  MailCheck,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { STARTER_CATALOG } from '../data/starterCatalog';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  compressImageFileToDataUrl,
  formatBytes,
  formatCurrencyINR,
  isValidMediaUrl,
  isValidQrCodeUrl,
  isValidThumbnailUrl,
  isValidUpiId,
  slugifyMovieId,
} from '../lib/validation';
import {
  DEFAULT_PRICE_INR,
  Movie,
  MovieFormInput,
  PaymentSettings,
} from '../types';
import { BrandLogo } from './BrandLogo';

interface AdminPanelProps {
  movies: Movie[];
  paymentSettings: PaymentSettings;
}

const EMPTY_FORM: MovieFormInput = {
  title: '',
  synopsis: '',
  genre: 'Thriller',
  language: 'Hindi',
  duration: '2h 15m',
  releaseYear: new Date().getFullYear(),
  thumbnailUrl: '',
  backdropUrl: '',
  trailerUrl: '',
  fullVideoUrl: '',
  downloadUrl: '',
  resolution: '1080p Full HD',
  fileSize: '850 MB',
  price: DEFAULT_PRICE_INR,
  aspectRatio: '16:9',
  featured: false,
};

type AdminTab = 'movies' | 'settings';

interface UploadProgressState {
  pct: number;
  label: string;
  paused: boolean;
}

const VIDEO_EXT_PATTERN = /\.(mp4|mkv|mov|webm|avi|m4v|3gp|ts|flv|wmv)$/i;

function isSupportedVideoFile(file: File): boolean {
  if (file.type && (file.type.startsWith('video/') || file.type === 'application/x-matroska')) {
    return true;
  }
  return VIDEO_EXT_PATTERN.test(file.name);
}

function resolveVideoContentType(file: File): string {
  if (file.type && file.type.startsWith('video/')) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  if (lower.endsWith('.3gp')) return 'video/3gpp';
  if (lower.endsWith('.ts')) return 'video/mp2t';
  return 'application/octet-stream';
}

function getStorageUploadErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'storage/unauthorized':
      return 'Upload blocked by Firebase Storage rules. Allow admin/authenticated writes in Firebase Console → Storage → Rules.';
    case 'storage/unauthenticated':
      return 'Your admin session expired. Please sign in again and retry the upload.';
    case 'storage/retry-limit-exceeded':
      return 'Network dropped or timed out while uploading. Switch to a stable Wi-Fi/5G connection and try again.';
    case 'storage/quota-exceeded':
      return 'Firebase Storage quota exceeded. Upgrade or free up storage space in Firebase Console.';
    case 'storage/bucket-not-found':
    case 'storage/project-not-found':
      return 'Firebase Storage is not set up yet. Open Firebase Console → Storage → Get Started.';
    case 'storage/invalid-argument':
      return 'The selected video file could not be read by the browser. Try another .mp4, .mkv, .mov, or .webm file.';
    default:
      return 'Video upload failed due to a network drop or storage rule block. Check your connection and Firebase Storage setup.';
  }
}

export function AdminPanel({ movies, paymentSettings }: AdminPanelProps) {
  const { user, isAdmin, isAdminEmail, resendVerificationEmail, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('movies');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Movie upload modal state
  const [form, setForm] = useState<MovieFormInput>(EMPTY_FORM);
  const [movieModalOpen, setMovieModalOpen] = useState(false);
  const [savingMovie, setSavingMovie] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [thumbBusy, setThumbBusy] = useState(false);

  // Upload progress bars & selected file metadata
  const [thumbFileName, setThumbFileName] = useState<string>('');
  const [previewUpload, setPreviewUpload] = useState<UploadProgressState | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{ name: string; size: string; localUrl: string } | null>(null);
  const [movieUpload, setMovieUpload] = useState<UploadProgressState | null>(null);
  const [movieMeta, setMovieMeta] = useState<{ name: string; size: string } | null>(null);
  const [modalError, setModalError] = useState<string>('');

  const previewTaskRef = useRef<UploadTask | null>(null);
  const movieTaskRef = useRef<UploadTask | null>(null);
  const previewUploadingRef = useRef(false);
  const movieUploadingRef = useRef(false);
  const latestFormRef = useRef<MovieFormInput>(EMPTY_FORM);
  const latestMovieMetaRef = useRef<{ name: string; size: string } | null>(null);

  // Brand Logo & Payment Settings state
  const [logoUrl, setLogoUrl] = useState(paymentSettings.logoUrl || '');
  const [upiId, setUpiId] = useState(paymentSettings.upiId);
  const [payeeName, setPayeeName] = useState(paymentSettings.payeeName);
  const [qrCodeUrl, setQrCodeUrl] = useState(paymentSettings.qrCodeUrl || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [processingLogo, setProcessingLogo] = useState(false);
  const [processingQr, setProcessingQr] = useState(false);

  useEffect(() => {
    setLogoUrl(paymentSettings.logoUrl || '');
    setUpiId(paymentSettings.upiId);
    setPayeeName(paymentSettings.payeeName);
    setQrCodeUrl(paymentSettings.qrCodeUrl || '');
  }, [
    paymentSettings.logoUrl,
    paymentSettings.upiId,
    paymentSettings.payeeName,
    paymentSettings.qrCodeUrl,
  ]);

  useEffect(() => {
    latestFormRef.current = form;
  }, [form]);

  useEffect(() => {
    latestMovieMetaRef.current = movieMeta;
  }, [movieMeta]);

  useEffect(() => {
    return () => {
      if (previewMeta?.localUrl) {
        URL.revokeObjectURL(previewMeta.localUrl);
      }
    };
  }, [previewMeta?.localUrl]);

  useEffect(() => {
    const isUploading = Boolean(previewUpload || movieUpload);
    if (!isUploading) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [previewUpload, movieUpload]);

  const liveMovies = useMemo(() => movies.filter((m) => !m.isPreviewOnly), [movies]);

  const isUploadingAnyVideo = Boolean(previewUpload || movieUpload);

  const canAutoPublish = useCallback((candidate: MovieFormInput): boolean => {
    const parsedPrice = Number(candidate.price);
    return (
      Boolean(candidate.title.trim()) &&
      isValidThumbnailUrl(candidate.thumbnailUrl) &&
      isValidMediaUrl(candidate.trailerUrl) &&
      isValidMediaUrl(candidate.fullVideoUrl) &&
      Number.isFinite(parsedPrice) &&
      parsedPrice >= 1 &&
      parsedPrice <= 100000
    );
  }, []);

  if (!isAdminEmail || !user) {
    return (
      <div className="max-w-lg mx-auto px-6 py-24 text-center">
        <AlertCircle className="w-8 h-8 text-rose-400 mx-auto mb-3" />
        <h1 className="font-display text-2xl font-bold text-white">Restricted Admin Area</h1>
        <p className="text-sm text-slate-400 mt-2">
          Sign in with the administrator account to upload or manage movies.
        </p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-6 py-24 text-center">
        <MailCheck className="w-8 h-8 text-amber-300 mx-auto mb-3" />
        <h1 className="font-display text-2xl font-bold text-white">Verify Admin Account</h1>
        <p className="text-sm text-slate-400 mt-2">
          Verify your administrator email address (or sign in with Google) to open the Admin
          Console.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={verifyBusy}
            onClick={async () => {
              setVerifyBusy(true);
              try {
                await resendVerificationEmail();
                setFeedback({ type: 'ok', text: 'Verification link sent.' });
              } catch {
                setFeedback({ type: 'err', text: 'Please wait a moment before resending.' });
              } finally {
                setVerifyBusy(false);
              }
            }}
            className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Resend Email
          </button>
          <button
            type="button"
            disabled={verifyBusy}
            onClick={async () => {
              setVerifyBusy(true);
              try {
                await refreshUser();
              } finally {
                setVerifyBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${verifyBusy ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>
        {feedback && <p className="mt-4 text-xs text-slate-300">{feedback.text}</p>}
      </div>
    );
  }

  function resetUploadModalState() {
    if (previewTaskRef.current) {
      previewTaskRef.current.cancel();
      previewTaskRef.current = null;
    }
    if (movieTaskRef.current) {
      movieTaskRef.current.cancel();
      movieTaskRef.current = null;
    }
    previewUploadingRef.current = false;
    movieUploadingRef.current = false;
    if (previewMeta?.localUrl) {
      URL.revokeObjectURL(previewMeta.localUrl);
    }
    setForm(EMPTY_FORM);
    latestFormRef.current = EMPTY_FORM;
    setThumbFileName('');
    setPreviewMeta(null);
    setMovieMeta(null);
    latestMovieMetaRef.current = null;
    setPreviewUpload(null);
    setMovieUpload(null);
    setModalError('');
  }

  function handleOpenNewMovieModal() {
    setFeedback(null);
    resetUploadModalState();
    setMovieModalOpen(true);
  }

  function handleCloseMovieModal() {
    setMovieModalOpen(false);
    resetUploadModalState();
  }

  async function handleThumbnailUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setThumbBusy(true);
    setModalError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 640);
      setForm((f) => ({ ...f, thumbnailUrl: dataUrl }));
      setThumbFileName(file.name);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to process thumbnail image.');
    } finally {
      setThumbBusy(false);
      e.target.value = '';
    }
  }

  async function commitMovieRecord(candidate: MovieFormInput, successText: string) {
    if (!user) return;
    const downloadTarget = candidate.downloadUrl.trim() || candidate.fullVideoUrl.trim();
    const parsedPrice = Number(candidate.price);

    setSavingMovie(true);
    try {
      const movieId = slugifyMovieId(candidate.title);
      const batch = writeBatch(db);
      const movieRef = doc(db, 'movies', movieId);
      const streamRef = doc(db, 'movieStreams', movieId);

      batch.set(movieRef, {
        title: candidate.title.trim().slice(0, 120),
        synopsis: (
          candidate.synopsis.trim() || 'Watch the 15s preview and unlock full HD download.'
        ).slice(0, 800),
        genre: (candidate.genre.trim() || 'Drama').slice(0, 40),
        language: candidate.language,
        duration: (candidate.duration.trim() || '2h 00m').slice(0, 24),
        releaseYear: Number(candidate.releaseYear) || new Date().getFullYear(),
        thumbnailUrl: candidate.thumbnailUrl.trim(),
        trailerUrl: candidate.trailerUrl.trim(),
        price: parsedPrice,
        aspectRatio: candidate.aspectRatio,
        soldCount: 0,
        featured: Boolean(candidate.featured),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(streamRef, {
        movieId,
        fullVideoUrl: candidate.fullVideoUrl.trim(),
        downloadUrl: downloadTarget,
        resolution: (candidate.resolution.trim() || '1080p Full HD').slice(0, 32),
        fileSize: (candidate.fileSize.trim() || latestMovieMetaRef.current?.size || 'HD Video').slice(0, 32),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      handleCloseMovieModal();
      setActiveTab('movies');
      setFeedback({ type: 'ok', text: successText });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'movies');
    } finally {
      setSavingMovie(false);
    }
  }

  function handleTogglePauseUpload(target: 'preview' | 'full') {
    const task = target === 'preview' ? previewTaskRef.current : movieTaskRef.current;
    const state = target === 'preview' ? previewUpload : movieUpload;
    const setter = target === 'preview' ? setPreviewUpload : setMovieUpload;
    if (!task || !state) return;

    if (state.paused) {
      task.resume();
      setter((prev) => (prev ? { ...prev, paused: false } : null));
    } else {
      task.pause();
      setter((prev) => (prev ? { ...prev, paused: true } : null));
    }
  }

  function handleCancelUpload(target: 'preview' | 'full') {
    if (target === 'preview') {
      previewTaskRef.current?.cancel();
      previewTaskRef.current = null;
      previewUploadingRef.current = false;
      setPreviewUpload(null);
    } else {
      movieTaskRef.current?.cancel();
      movieTaskRef.current = null;
      movieUploadingRef.current = false;
      setMovieUpload(null);
    }
  }

  function handleVideoUpload(e: React.ChangeEvent<HTMLInputElement>, target: 'preview' | 'full') {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setModalError('');

    if (!isSupportedVideoFile(file)) {
      setModalError('Please select a valid video file (.mp4, .mkv, .mov, .webm, or .avi).');
      return;
    }

    // Cancel any previous in-flight upload on the same slot
    if (target === 'preview' && previewTaskRef.current) {
      previewTaskRef.current.cancel();
      previewTaskRef.current = null;
    }
    if (target === 'full' && movieTaskRef.current) {
      movieTaskRef.current.cancel();
      movieTaskRef.current = null;
    }

    const formattedSize = formatBytes(file.size);

    if (target === 'preview') {
      if (previewMeta?.localUrl) {
        URL.revokeObjectURL(previewMeta.localUrl);
      }
      const localUrl = URL.createObjectURL(file);
      setPreviewMeta({ name: file.name, size: formattedSize, localUrl });
      previewUploadingRef.current = true;
    } else {
      const nextMeta = { name: file.name, size: formattedSize };
      setMovieMeta(nextMeta);
      latestMovieMetaRef.current = nextMeta;
      movieUploadingRef.current = true;
    }

    const setter = target === 'preview' ? setPreviewUpload : setMovieUpload;
    // Keep filename concise so the Storage download URL always stays well below 500 chars
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60);
    const storageRef = ref(storage, `movies/${target}/${Date.now()}_${safeName}`);
    // Stream the File blob directly in resumable chunks — never loads into base64/RAM
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: resolveVideoContentType(file),
    });

    if (target === 'preview') {
      previewTaskRef.current = uploadTask;
    } else {
      movieTaskRef.current = uploadTask;
    }

    setter({
      pct: 0,
      label: `${formatBytes(0)} / ${formattedSize}`,
      paused: false,
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const total = snapshot.totalBytes || file.size || 1;
        const pct = Math.min(100, Math.round((snapshot.bytesTransferred / total) * 100));
        setter({
          pct,
          label: `${formatBytes(snapshot.bytesTransferred)} / ${formatBytes(total)}`,
          paused: snapshot.state === 'paused',
        });
      },
      (err) => {
        if (target === 'preview') {
          previewTaskRef.current = null;
          previewUploadingRef.current = false;
        } else {
          movieTaskRef.current = null;
          movieUploadingRef.current = false;
        }
        setter(null);
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'storage/canceled') return;
        console.error('Storage upload error:', err);
        setModalError(getStorageUploadErrorMessage(err));
      },
      async () => {
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          const updatedForm: MovieFormInput =
            target === 'preview'
              ? { ...latestFormRef.current, trailerUrl: url }
              : {
                  ...latestFormRef.current,
                  fullVideoUrl: url,
                  downloadUrl: url,
                  fileSize: formattedSize,
                };
          latestFormRef.current = updatedForm;
          setForm(updatedForm);

          if (target === 'preview') {
            previewTaskRef.current = null;
            previewUploadingRef.current = false;
          } else {
            movieTaskRef.current = null;
            movieUploadingRef.current = false;
          }
          setter(null);

          // Automatically save & publish once upload hits 100% if all required fields are ready
          const bothDone = !previewUploadingRef.current && !movieUploadingRef.current;
          if (bothDone && canAutoPublish(updatedForm)) {
            await commitMovieRecord(updatedForm, 'Video uploaded (100%) and movie published.');
          }
        } catch (err) {
          if (target === 'preview') {
            previewTaskRef.current = null;
            previewUploadingRef.current = false;
          } else {
            movieTaskRef.current = null;
            movieUploadingRef.current = false;
          }
          setter(null);
          console.error('Storage download URL error:', err);
          setModalError(getStorageUploadErrorMessage(err));
        }
      },
    );
  }

  async function handleSaveClip(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setModalError('');
    setFeedback(null);

    if (isUploadingAnyVideo) {
      setModalError('Uploading video, please wait until it reaches 100%.');
      return;
    }
    if (!form.title.trim()) {
      setModalError('Movie title is required.');
      return;
    }
    if (!isValidThumbnailUrl(form.thumbnailUrl)) {
      setModalError('Please upload a thumbnail image from your gallery or files.');
      return;
    }
    if (!isValidMediaUrl(form.trailerUrl)) {
      setModalError('Please upload the 15-second preview clip before publishing.');
      return;
    }
    if (!isValidMediaUrl(form.fullVideoUrl)) {
      setModalError('Please upload the full movie video file before publishing.');
      return;
    }

    const parsedPrice = Number(form.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 100000) {
      setModalError('Price must be between ₹1 and ₹1,00,000.');
      return;
    }

    await commitMovieRecord(form, 'New movie published.');
  }

  async function handleDeleteClip(movie: Movie) {
    setFeedback(null);
    setBusyId(movie.id);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'movies', movie.id));
      batch.delete(doc(db, 'movieStreams', movie.id));
      await batch.commit();
      setFeedback({ type: 'ok', text: `Deleted "${movie.title}".` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `movies/${movie.id}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSeedStarterCatalog() {
    if (!user) return;
    setFeedback(null);
    setSeeding(true);
    try {
      const batch = writeBatch(db);
      for (const item of STARTER_CATALOG) {
        const movieRef = doc(db, 'movies', item.movie.id);
        const streamRef = doc(db, 'movieStreams', item.movie.id);
        const movieData: Record<string, unknown> = {
          title: item.movie.title,
          synopsis: item.movie.synopsis,
          genre: item.movie.genre,
          language: item.movie.language || 'Hindi',
          duration: item.movie.duration,
          releaseYear: item.movie.releaseYear,
          thumbnailUrl: item.movie.thumbnailUrl,
          trailerUrl: item.movie.trailerUrl,
          price: item.movie.price,
          aspectRatio: item.movie.aspectRatio || '16:9',
          soldCount: 0,
          featured: item.movie.featured,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (item.movie.backdropUrl) {
          movieData.backdropUrl = item.movie.backdropUrl;
        }
        batch.set(movieRef, movieData);
        batch.set(streamRef, {
          ...item.stream,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setFeedback({ type: 'ok', text: 'Published 5 starter movies (Hindi & Kannada).' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'movies');
    } finally {
      setSeeding(false);
    }
  }

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingLogo(true);
    setFeedback(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 320);
      setLogoUrl(dataUrl);
      setFeedback({ type: 'ok', text: 'Custom logo ready. Click "Save Settings" to apply.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not read logo image file.',
      });
    } finally {
      setProcessingLogo(false);
      e.target.value = '';
    }
  }

  async function handleQrFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingQr(true);
    setFeedback(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 560);
      setQrCodeUrl(dataUrl);
      setFeedback({ type: 'ok', text: 'QR code ready. Click "Save Settings" to apply.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not read QR image file.',
      });
    } finally {
      setProcessingQr(false);
      e.target.value = '';
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!isValidUpiId(upiId)) {
      setFeedback({ type: 'err', text: 'Enter a valid merchant UPI ID (e.g., name@bank).' });
      return;
    }
    if (!payeeName.trim()) {
      setFeedback({ type: 'err', text: 'Brand payee name is required.' });
      return;
    }
    const cleanQr = qrCodeUrl.trim();
    if (cleanQr && !isValidQrCodeUrl(cleanQr)) {
      setFeedback({
        type: 'err',
        text: 'QR code must be a valid HTTPS URL or uploaded image under 300 KB.',
      });
      return;
    }
    const cleanLogo = logoUrl.trim();
    if (cleanLogo && !isValidQrCodeUrl(cleanLogo)) {
      setFeedback({
        type: 'err',
        text: 'Logo must be a valid HTTPS URL or uploaded image under 300 KB.',
      });
      return;
    }

    setSavingSettings(true);
    try {
      const payload: Record<string, unknown> = {
        upiId: upiId.trim(),
        payeeName: payeeName.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      };
      if (cleanQr) payload.qrCodeUrl = cleanQr;
      if (cleanLogo) payload.logoUrl = cleanLogo;

      await setDoc(doc(db, 'settings', 'payment'), payload);
      setFeedback({ type: 'ok', text: 'Star Movies logo and checkout settings saved.' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/payment');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-6 pb-24">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">
            Admin Console
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Upload new movies or remove titles anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenNewMovieModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-blue-950/50"
        >
          <Plus className="w-5 h-5" />
          Upload Movie
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-4 px-4 py-3 rounded-lg text-sm border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Simple 2-Tab Navigation */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0F1117] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setActiveTab('movies')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'movies' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Movies ({liveMovies.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'settings' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Logo &amp; Settings
        </button>
      </div>

      {/* Tab 1: Movies (Upload + One-Click Delete) */}
      {activeTab === 'movies' && (
        <div className="space-y-4">
          {liveMovies.length === 0 ? (
            <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center space-y-4">
              <p className="text-sm text-slate-400">
                No movies uploaded yet. Tap the <strong>+ Upload Movie</strong> button to add your
                first Hindi or Kannada movie.
              </p>
              <button
                type="button"
                onClick={() => void handleSeedStarterCatalog()}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {seeding ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Film className="w-4 h-4" />
                )}
                Add Starter Catalog (5 Movies)
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-xl bg-[#0F1117] border border-white/[0.08] overflow-hidden">
              {liveMovies.map((movie) => (
                <div
                  key={movie.id}
                  className="flex items-center justify-between gap-4 p-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <img
                      src={movie.thumbnailUrl}
                      alt={movie.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-16 rounded-md object-cover bg-[#161B29] shrink-0"
                    />
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                        {movie.title}
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums truncate">
                        {movie.language ? `${movie.language} · ` : ''}
                        {movie.duration} · {formatCurrencyINR(movie.price)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDeleteClip(movie)}
                    disabled={busyId === movie.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-600 border border-rose-500/35 hover:border-rose-500 text-xs font-semibold text-rose-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {busyId === movie.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Custom App Logo & Private Checkout Settings */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-2xl rounded-xl bg-[#0F1117] border border-white/[0.08] p-6 space-y-6"
        >
          {/* Custom Star Movies Logo Upload */}
          <div className="space-y-4 pb-6 border-b border-white/[0.08]">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">App Logo</h2>
              <p className="text-xs text-slate-400 mt-1">
                Upload a custom Star Movies logo image or leave blank to use the default cinema play
                badge.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="px-4 py-3 rounded-xl bg-[#07080B] border border-white/10 inline-flex items-center">
                <BrandLogo logoUrl={logoUrl || undefined} compact />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors cursor-pointer">
                  {processingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5" />
                  )}
                  Upload Logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleLogoFileChange(e)}
                    className="hidden"
                  />
                </label>

                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    Use Default Badge
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Private Checkout Routing (Hidden from Public UI) */}
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Private Checkout Routing
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Your merchant ID stays hidden from public text and is used only inside payment app
                links and the QR code.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5" htmlFor="setting-upi">
                    Merchant UPI ID
                  </label>
                  <input
                    id="setting-upi"
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="merchant@bank"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 font-mono text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1.5" htmlFor="setting-payee">
                    Brand Payee Name
                  </label>
                  <input
                    id="setting-payee"
                    type="text"
                    required
                    maxLength={80}
                    value={payeeName}
                    onChange={(e) => setPayeeName(e.target.value)}
                    placeholder="Star Movies"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="flex flex-col items-center rounded-xl bg-[#07080B] border border-white/[0.08] p-4 text-center space-y-3">
                {qrCodeUrl ? (
                  <div className="p-2 rounded-lg bg-white">
                    <img
                      src={qrCodeUrl}
                      alt="Checkout QR"
                      className="w-28 h-28 object-contain"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 py-6">
                    Auto-generates dynamic QR with exact movie price.
                  </p>
                )}

                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white cursor-pointer">
                    {processingQr ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    {qrCodeUrl ? 'Replace QR' : 'Upload QR'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleQrFileChange(e)}
                      className="hidden"
                    />
                  </label>
                  {qrCodeUrl && (
                    <button
                      type="button"
                      onClick={() => setQrCodeUrl('')}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 text-xs text-rose-200 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings || processingLogo || processingQr}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Settings
          </button>
        </form>
      )}

      {/* Prominent Floating "+" Upload Movie Button */}
      <button
        type="button"
        onClick={handleOpenNewMovieModal}
        aria-label="Upload new movie"
        title="Upload Movie"
        className="fixed bottom-6 right-5 sm:right-8 z-40 inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-2xl shadow-blue-950/80 border border-blue-400/35 transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="w-7 h-7" />
      </button>

      {/* Upload Movie Modal — Direct File Uploads Only (No URL Link Boxes) */}
      {movieModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/84 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Upload new movie"
        >
          <form
            onSubmit={handleSaveClip}
            className="relative w-full max-w-2xl rounded-2xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/80 overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-white/[0.08] shrink-0">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  Upload New Movie
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Select files directly from your gallery or phone file manager.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseMovieModal}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close upload form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
              {modalError && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-title">
                  Movie Title *
                </label>
                <input
                  id="modal-clip-title"
                  type="text"
                  required
                  maxLength={120}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Enter movie title"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-synopsis">
                  Description *
                </label>
                <textarea
                  id="modal-clip-synopsis"
                  rows={2}
                  required
                  maxLength={800}
                  value={form.synopsis}
                  onChange={(e) => setForm((f) => ({ ...f, synopsis: e.target.value }))}
                  placeholder="Short description shown on the movie page..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-language">
                    Language *
                  </label>
                  <select
                    id="modal-clip-language"
                    value={form.language}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        language: e.target.value === 'Kannada' ? 'Kannada' : 'Hindi',
                      }))
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="Hindi">Hindi</option>
                    <option value="Kannada">Kannada</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-duration">
                    Duration *
                  </label>
                  <input
                    id="modal-clip-duration"
                    type="text"
                    required
                    maxLength={24}
                    value={form.duration}
                    onChange={(e) => setForm((f) => ({ ...f, duration: e.target.value }))}
                    placeholder="2h 15m"
                    className="w-full px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-price">
                    Custom Price (₹) *
                  </label>
                  <input
                    id="modal-clip-price"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) }))}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {/* 1. Thumbnail Direct Image Upload Dropzone */}
              <div className="rounded-xl bg-[#07080B] border border-dashed border-white/15 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-400/25 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-4 h-4 text-blue-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Thumbnail Image *</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {thumbFileName || 'Choose poster image from gallery'}
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    {thumbBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {form.thumbnailUrl ? 'Change Image' : 'Upload Image'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleThumbnailUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>

                {form.thumbnailUrl && (
                  <div className="flex items-center gap-3 pt-1">
                    <img
                      src={form.thumbnailUrl}
                      alt="Selected thumbnail preview"
                      className="w-16 h-22 rounded-lg object-cover border border-white/15 bg-[#0F1117]"
                    />
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      Thumbnail ready
                    </span>
                  </div>
                )}
              </div>

              {/* 2. 15-Second Preview Clip Direct Video Upload Dropzone */}
              <div className="rounded-xl bg-[#07080B] border border-dashed border-white/15 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-400/25 flex items-center justify-center shrink-0">
                      <Video className="w-4 h-4 text-blue-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">15-Second Preview Clip *</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {previewMeta
                          ? `${previewMeta.name} (${previewMeta.size})`
                          : 'Upload short preview video from gallery'}
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {form.trailerUrl ? 'Change Clip' : 'Upload Clip'}
                    <input
                      type="file"
                      accept="video/*,.mkv,.mp4,.mov,.webm,.avi"
                      onChange={(e) => handleVideoUpload(e, 'preview')}
                      className="hidden"
                    />
                  </label>
                </div>

                {previewUpload && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-blue-300 tabular-nums">
                      <span>
                        {previewUpload.paused
                          ? `Paused: ${previewUpload.pct}%`
                          : `Uploading: ${previewUpload.pct}%...`}
                      </span>
                      <span className="text-slate-400">{previewUpload.label}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all ${previewUpload.paused ? 'bg-amber-400' : 'bg-[#2563EB]'}`}
                        style={{ width: `${previewUpload.pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleTogglePauseUpload('preview')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-slate-200 cursor-pointer"
                      >
                        {previewUpload.paused ? (
                          <Play className="w-3 h-3" />
                        ) : (
                          <Pause className="w-3 h-3" />
                        )}
                        {previewUpload.paused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelUpload('preview')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-medium text-rose-200 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {!previewUpload && (previewMeta?.localUrl || form.trailerUrl) && (
                  <div className="space-y-2 pt-1">
                    <video
                      src={previewMeta?.localUrl || form.trailerUrl}
                      controls
                      playsInline
                      className="w-full max-h-48 rounded-lg bg-black border border-white/10"
                    />
                    {form.trailerUrl && (
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                        <CheckCircle2 className="w-4 h-4" />
                        Preview clip uploaded &amp; checked
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Full Movie File Direct Resumable Upload Dropzone (Any File Size & Format) */}
              <div className="rounded-xl bg-[#07080B] border border-dashed border-white/15 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
                      <Film className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Full Movie File *</p>
                      {movieMeta ? (
                        <p className="text-[11px] text-slate-300 flex items-center gap-1.5 min-w-0 mt-0.5">
                          <span className="truncate">{movieMeta.name}</span>
                          <span className="shrink-0 font-mono text-emerald-300 tabular-nums">
                            ({movieMeta.size})
                          </span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-400 truncate">
                          MP4, MKV, MOV, WEBM or AVI — resumable upload of any size
                        </p>
                      )}
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {form.fullVideoUrl ? 'Replace File' : 'Upload Movie'}
                    <input
                      type="file"
                      accept="video/*,.mkv,.mp4,.mov,.webm,.avi"
                      onChange={(e) => handleVideoUpload(e, 'full')}
                      className="hidden"
                    />
                  </label>
                </div>

                {movieUpload && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-300 tabular-nums">
                      <span>
                        {movieUpload.paused
                          ? `Paused: ${movieUpload.pct}%`
                          : `Uploading: ${movieUpload.pct}%...`}
                      </span>
                      <span className="text-slate-300">{movieUpload.label}</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all ${movieUpload.paused ? 'bg-amber-400' : 'bg-emerald-500'}`}
                        style={{ width: `${movieUpload.pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-400">
                        Streaming in chunks — keep this tab open.
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePauseUpload('full')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-slate-200 cursor-pointer"
                        >
                          {movieUpload.paused ? (
                            <Play className="w-3 h-3" />
                          ) : (
                            <Pause className="w-3 h-3" />
                          )}
                          {movieUpload.paused ? 'Resume' : 'Pause'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelUpload('full')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-medium text-rose-200 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!movieUpload && form.fullVideoUrl && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    Full movie uploaded ({form.fileSize}) &amp; ready for buyers
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#0B0D12] shrink-0">
              <button
                type="button"
                onClick={handleCloseMovieModal}
                className="px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-sm font-medium text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMovie || thumbBusy || isUploadingAnyVideo}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {savingMovie || isUploadingAnyVideo ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {isUploadingAnyVideo
                  ? 'Uploading video, please wait...'
                  : savingMovie
                    ? 'Publishing...'
                    : 'Publish Movie'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
