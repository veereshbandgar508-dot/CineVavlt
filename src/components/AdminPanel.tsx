import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  MailCheck,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { STARTER_CATALOG } from '../data/starterCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  compressImageFileToDataUrl,
  compressPreviewClipToDataUrl,
  formatBytes,
  formatCurrencyINR,
  formatTimestamp,
  isValidMediaUrl,
  isValidQrCodeUrl,
  isValidThumbnailUrl,
  isValidTrailerUrl,
  isValidUpiId,
  parseGoogleDriveEmbedUrl,
  slugifyMovieId,
} from '../lib/validation';
import {
  DEFAULT_PRICE_INR,
  Movie,
  MovieFormInput,
  MovieStream,
  PaymentRequest,
  PaymentSettings,
  SCHEMA_LIMITS,
} from '../types';
import { BrandLogo } from './BrandLogo';

export type AdminTab = 'movies' | 'sales' | 'settings';

interface AdminPanelProps {
  movies: Movie[];
  paymentSettings: PaymentSettings;
  paymentRequests?: PaymentRequest[];
  initialTab?: AdminTab;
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
  fileSize: 'HD Link',
  price: DEFAULT_PRICE_INR,
  aspectRatio: '16:9',
  featured: false,
};

const VIDEO_EXT_PATTERN = /\.(mp4|mkv|mov|webm|avi|m4v|3gp|ts|flv|wmv)$/i;

function isSupportedVideoFile(file: File): boolean {
  if (file.type && (file.type.startsWith('video/') || file.type === 'application/x-matroska')) {
    return true;
  }
  return VIDEO_EXT_PATTERN.test(file.name);
}

export function AdminPanel({
  movies,
  paymentSettings,
  paymentRequests = [],
  initialTab,
}: AdminPanelProps) {
  const { user, isAdmin, isAdminEmail, resendVerificationEmail, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab || 'movies');
  const [viewingShot, setViewingShot] = useState<{
    url: string;
    movieTitle: string;
    buyerName: string;
    amount: number;
    timeLabel: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // Movie upload / edit modal state
  const [form, setForm] = useState<MovieFormInput>(EMPTY_FORM);
  const [editingMovieId, setEditingMovieId] = useState<string | null>(null);
  const [loadingEditStream, setLoadingEditStream] = useState(false);
  const [priceInput, setPriceInput] = useState<string>(String(DEFAULT_PRICE_INR));
  const [movieModalOpen, setMovieModalOpen] = useState(false);
  const [savingMovie, setSavingMovie] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [thumbBusy, setThumbBusy] = useState(false);

  // Local preview processing state (no Firebase Storage)
  const [thumbFileName, setThumbFileName] = useState<string>('');
  const [previewProgress, setPreviewProgress] = useState<number | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{ name: string; size: string } | null>(null);
  const [previewLinkInput, setPreviewLinkInput] = useState<string>('');
  const [modalError, setModalError] = useState<string>('');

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

  const liveMovies = useMemo(() => movies.filter((m) => !m.isPreviewOnly), [movies]);
  const isProcessingPreview = previewProgress !== null;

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
    setForm(EMPTY_FORM);
    setEditingMovieId(null);
    setLoadingEditStream(false);
    setPriceInput(String(DEFAULT_PRICE_INR));
    setThumbFileName('');
    setPreviewMeta(null);
    setPreviewProgress(null);
    setPreviewLinkInput('');
    setModalError('');
  }

  function handleOpenNewMovieModal() {
    setFeedback(null);
    resetUploadModalState();
    setMovieModalOpen(true);
  }

  async function handleOpenEditMovieModal(movie: Movie) {
    setFeedback(null);
    resetUploadModalState();
    setEditingMovieId(movie.id);
    setForm({
      id: movie.id,
      title: movie.title,
      synopsis: movie.synopsis,
      genre: movie.genre || 'Drama',
      language: movie.language || 'Hindi',
      duration: movie.duration || '2h 00m',
      releaseYear: movie.releaseYear || new Date().getFullYear(),
      thumbnailUrl: movie.thumbnailUrl,
      backdropUrl: movie.backdropUrl || '',
      trailerUrl: movie.trailerUrl,
      fullVideoUrl: '',
      downloadUrl: '',
      resolution: '1080p Full HD',
      fileSize: 'HD Link',
      price: movie.price,
      aspectRatio: movie.aspectRatio || '16:9',
      featured: Boolean(movie.featured),
    });
    setPriceInput(String(movie.price));
    if (movie.trailerUrl && !movie.trailerUrl.startsWith('data:video/')) {
      setPreviewLinkInput(movie.trailerUrl);
    } else if (movie.trailerUrl?.startsWith('data:video/')) {
      const approxBytes = Math.round((movie.trailerUrl.length * 3) / 4);
      setPreviewMeta({ name: 'Saved preview clip', size: formatBytes(approxBytes) });
    }
    setThumbFileName('Current thumbnail');
    setMovieModalOpen(true);

    setLoadingEditStream(true);
    try {
      const streamSnap = await getDoc(doc(db, 'movieStreams', movie.id));
      if (streamSnap.exists()) {
        const stream = streamSnap.data() as MovieStream;
        setForm((prev) =>
          prev.id === movie.id
            ? {
                ...prev,
                fullVideoUrl: stream.fullVideoUrl || '',
                downloadUrl: stream.downloadUrl || stream.fullVideoUrl || '',
                resolution: stream.resolution || '1080p Full HD',
                fileSize: stream.fileSize || 'HD Link',
              }
            : prev,
        );
      }
    } catch (err) {
      console.error('Could not load movie stream for editing:', err);
    } finally {
      setLoadingEditStream(false);
    }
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
      // Keep compressed thumbnail <= 180 KB so thumbnail + 15s preview always fit under Firestore 1 MiB limit
      const dataUrl = await compressImageFileToDataUrl(
        file,
        600,
        SCHEMA_LIMITS.thumbnailUploadMax,
      );
      setForm((f) => ({ ...f, thumbnailUrl: dataUrl }));
      setThumbFileName(file.name);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to process thumbnail image.');
    } finally {
      setThumbBusy(false);
      e.target.value = '';
    }
  }

  async function handlePreviewFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setModalError('');

    if (!isSupportedVideoFile(file)) {
      setModalError('Please select a valid video clip (.mp4, .webm, .mov, or .mkv).');
      return;
    }

    setPreviewProgress(5);
    setPreviewMeta({ name: file.name, size: formatBytes(file.size) });
    setPreviewLinkInput('');

    try {
      const dataUrl = await compressPreviewClipToDataUrl(file, {
        maxSeconds: 15,
        maxDataUrlLen: SCHEMA_LIMITS.trailerUrl.max,
        onProgress: (pct) => setPreviewProgress(pct),
      });
      const approxBytes = Math.round((dataUrl.length * 3) / 4);
      setForm((f) => ({ ...f, trailerUrl: dataUrl }));
      setPreviewMeta({ name: file.name, size: formatBytes(approxBytes) });
    } catch (err) {
      setPreviewMeta(null);
      setModalError(
        err instanceof Error
          ? err.message
          : 'Could not prepare preview clip. Pick a smaller clip or paste a Google Drive preview link below.',
      );
    } finally {
      setPreviewProgress(null);
    }
  }

  function handlePreviewLinkChange(value: string) {
    setPreviewLinkInput(value);
    const trimmed = value.trim();
    if (trimmed) {
      setPreviewMeta(null);
      setForm((f) => ({ ...f, trailerUrl: trimmed }));
    } else if (!form.trailerUrl.startsWith('data:video/')) {
      setForm((f) => ({ ...f, trailerUrl: '' }));
    }
  }

  async function commitMovieRecord(candidate: MovieFormInput, parsedPrice: number, successText: string) {
    if (!user) return;
    const downloadTarget = candidate.downloadUrl.trim() || candidate.fullVideoUrl.trim();
    const isEditing = Boolean(editingMovieId);

    setSavingMovie(true);
    try {
      const movieId = editingMovieId || slugifyMovieId(candidate.title);
      const batch = writeBatch(db);
      const movieRef = doc(db, 'movies', movieId);
      const streamRef = doc(db, 'movieStreams', movieId);

      if (isEditing) {
        batch.update(movieRef, {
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
          featured: Boolean(candidate.featured),
          updatedAt: serverTimestamp(),
        });

        const existingStream = await getDoc(streamRef);
        if (existingStream.exists()) {
          batch.update(streamRef, {
            fullVideoUrl: candidate.fullVideoUrl.trim(),
            downloadUrl: downloadTarget,
            resolution: (candidate.resolution.trim() || '1080p Full HD').slice(0, 32),
            fileSize: (candidate.fileSize.trim() || 'HD Link').slice(0, 32),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(streamRef, {
            movieId,
            fullVideoUrl: candidate.fullVideoUrl.trim(),
            downloadUrl: downloadTarget,
            resolution: (candidate.resolution.trim() || '1080p Full HD').slice(0, 32),
            fileSize: (candidate.fileSize.trim() || 'HD Link').slice(0, 32),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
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
          fileSize: (candidate.fileSize.trim() || 'HD Link').slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }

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

  async function handleSaveClip(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setModalError('');
    setFeedback(null);

    if (isProcessingPreview) {
      setModalError('Loading preview clip, please wait a moment...');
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
    if (!isValidTrailerUrl(form.trailerUrl)) {
      setModalError(
        'Please upload a crisp 15-second preview clip (under 580 KB) or paste a direct preview video link.',
      );
      return;
    }
    if (!isValidMediaUrl(form.fullVideoUrl)) {
      setModalError(
        'Please paste a valid private Full Movie Link (https://...) up to 500 characters.',
      );
      return;
    }

    const estimatedDocSize = form.thumbnailUrl.length + form.trailerUrl.length + 2048;
    if (estimatedDocSize > 1020000) {
      setModalError(
        'Combined thumbnail and preview clip are too large. Paste a direct preview video link (.mp4) or Google Drive preview link to keep crisp HD quality.',
      );
      return;
    }

    const parsedPrice = Number(priceInput.trim());
    if (!priceInput.trim() || !Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 100000) {
      setModalError('Please enter a valid price between ₹1 and ₹1,00,000.');
      return;
    }

    await commitMovieRecord(
      form,
      Math.round(parsedPrice),
      editingMovieId ? `Updated "${form.title.trim()}".` : 'Movie published successfully!',
    );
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

      {/* Clean 3-Tab Navigation */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0F1117] border border-white/[0.08] overflow-x-auto max-w-full">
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
          onClick={() => setActiveTab('sales')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'sales' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Sales ({paymentRequests.length})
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
                      className="w-20 aspect-video rounded-md object-cover bg-[#161B29] shrink-0"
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

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleOpenEditMovieModal(movie)}
                      disabled={busyId === movie.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-[#2563EB] border border-white/15 hover:border-[#2563EB] text-xs font-semibold text-slate-100 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>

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
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Sales & Payment Screenshots */}
      {activeTab === 'sales' && (
        <div className="space-y-4">
          {paymentRequests.length === 0 ? (
            <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center space-y-2">
              <Receipt className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-400">
                No movie purchases yet. Uploaded payment screenshots will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-xl bg-[#0F1117] border border-white/[0.08] overflow-hidden">
              {paymentRequests.map((req) => {
                const timeLabel = formatTimestamp(req.createdAt);
                return (
                  <div
                    key={req.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      {req.screenshotUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setViewingShot({
                              url: req.screenshotUrl!,
                              movieTitle: req.movieTitle,
                              buyerName: req.userName,
                              amount: req.amount,
                              timeLabel,
                            })
                          }
                          className="relative w-14 h-16 rounded-lg overflow-hidden border border-emerald-400/35 bg-[#07080B] shrink-0 group cursor-pointer"
                          title="View full payment screenshot"
                        >
                          <img
                            src={req.screenshotUrl}
                            alt={`Payment screenshot for ${req.movieTitle}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        </button>
                      ) : (
                        <div className="w-14 h-16 rounded-lg border border-white/10 bg-[#07080B] flex items-center justify-center shrink-0 text-slate-600">
                          <Receipt className="w-5 h-5" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-semibold text-white truncate">
                          {req.movieTitle}
                        </h3>
                        <p className="text-xs text-slate-300 mt-0.5 tabular-nums truncate">
                          {req.userName} ·{' '}
                          <strong className="text-emerald-300">
                            {formatCurrencyINR(req.amount)}
                          </strong>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums truncate">
                          {timeLabel}
                          {!req.screenshotUrl && req.utrNumber ? ` · Ref: ${req.utrNumber}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {req.screenshotUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setViewingShot({
                              url: req.screenshotUrl!,
                              movieTitle: req.movieTitle,
                              buyerName: req.userName,
                              amount: req.amount,
                              timeLabel,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Screenshot
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500 px-2.5 py-1 rounded bg-white/[0.04]">
                          Legacy UTR
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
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
                  {editingMovieId ? 'Edit Movie' : 'Upload New Movie'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editingMovieId
                    ? 'Update movie details, price, poster, 15s preview clip, or full movie link.'
                    : 'Upload poster & crisp 15s preview clip, then paste your private full movie link.'}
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
                    Movie Length / Time (e.g., 39m or 2h 15m) *
                  </label>
                  <input
                    id="modal-clip-duration"
                    type="text"
                    required
                    maxLength={24}
                    value={form.duration}
                    onChange={(e) => setForm((f) => ({ ...f, duration: e.target.value }))}
                    placeholder="39m or 2h 15m"
                    className="w-full px-3 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-price">
                    Custom Price (₹) *
                  </label>
                  <input
                    id="modal-clip-price"
                    type="text"
                    inputMode="numeric"
                    required
                    value={priceInput}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
                      setPriceInput(digits);
                      setForm((f) => ({ ...f, price: digits ? Number(digits) : 0 }));
                    }}
                    placeholder="199"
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
                      className="w-28 aspect-video rounded-lg object-cover border border-white/15 bg-[#0F1117]"
                    />
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      Thumbnail ready
                    </span>
                  </div>
                )}
              </div>

              {/* 2. 15-Second Preview Clip (Original Quality & Full Sound — No Compression) */}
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
                          ? `${previewMeta.name} (${previewMeta.size}) — original quality & sound`
                          : 'Zero compression — upload a crisp clip under 580 KB or paste a link below'}
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    {isProcessingPreview ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {form.trailerUrl ? 'Change Clip' : 'Select Clip'}
                    <input
                      type="file"
                      accept="video/*,.mp4,.webm,.mov,.mkv"
                      onChange={(e) => void handlePreviewFileSelect(e)}
                      className="hidden"
                    />
                  </label>
                </div>

                {isProcessingPreview && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-blue-300 tabular-nums">
                      <span>Reading original clip with full audio...</span>
                      <span>{previewProgress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all"
                        style={{ width: `${previewProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {!isProcessingPreview && form.trailerUrl && form.trailerUrl.startsWith('data:video/') && (
                  <div className="space-y-2 pt-1">
                    <video
                      src={form.trailerUrl}
                      controls
                      playsInline
                      preload="auto"
                      className="w-full max-h-48 rounded-lg bg-black border border-white/10"
                    />
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      Original quality &amp; sound ready ({previewMeta?.size || 'saved clip'})
                    </p>
                  </div>
                )}

                {/* Direct preview video link (for full HD clips over 580 KB) */}
                <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                  <label
                    htmlFor="modal-preview-link"
                    className="block text-[11px] text-slate-300 font-medium"
                  >
                    Or paste direct HD preview video link (.mp4 / Google Drive / YouTube)
                  </label>
                  <input
                    id="modal-preview-link"
                    type="url"
                    maxLength={500}
                    value={previewLinkInput}
                    onChange={(e) => handlePreviewLinkChange(e.target.value)}
                    placeholder="https://... .mp4 direct link or Google Drive preview URL"
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1117] border border-white/10 font-mono text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
                  />
                  {previewLinkInput.trim() && isValidTrailerUrl(previewLinkInput) && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {parseGoogleDriveEmbedUrl(previewLinkInput)
                        ? 'Google Drive HD preview link ready'
                        : 'Direct HD preview link ready (no compression)'}
                    </p>
                  )}
                </div>
              </div>

              {/* 3. Full Movie / Private Watch & Download Link Input */}
              <div className="rounded-xl bg-[#07080B] border border-emerald-500/25 p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0">
                    <Link2 className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="modal-full-movie-link"
                      className="block text-xs font-semibold text-white"
                    >
                      Full Movie / Private Watch &amp; Download Link *
                    </label>
                    <p className="text-[11px] text-slate-400">
                      Google Drive, Terabox, MediaFire, or any direct HD video link — hidden until
                      purchased.
                    </p>
                  </div>
                </div>

                <input
                  id="modal-full-movie-link"
                  type="url"
                  required
                  maxLength={500}
                  value={form.fullVideoUrl}
                  onChange={(e) => {
                    const url = e.target.value;
                    setForm((f) => ({
                      ...f,
                      fullVideoUrl: url,
                      downloadUrl: url,
                    }));
                  }}
                  placeholder={
                    loadingEditStream
                      ? 'Loading saved movie link...'
                      : 'https://drive.google.com/file/d/... or Terabox / MediaFire link'
                  }
                  disabled={loadingEditStream}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F1117] border border-white/10 font-mono text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                />

                {form.fullVideoUrl.trim() && isValidMediaUrl(form.fullVideoUrl) && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    Private link locked &amp; ready — buyers unlock it only after payment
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
                disabled={savingMovie || loadingEditStream || thumbBusy || isProcessingPreview}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {savingMovie || loadingEditStream || isProcessingPreview ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : editingMovieId ? (
                  <Pencil className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {isProcessingPreview
                  ? 'Reading preview clip...'
                  : loadingEditStream
                    ? 'Loading movie...'
                    : savingMovie
                      ? editingMovieId
                        ? 'Saving...'
                        : 'Publishing...'
                      : editingMovieId
                        ? 'Save Changes'
                        : 'Publish Movie'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Size Payment Screenshot Viewer Modal */}
      {viewingShot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Payment screenshot viewer"
          onClick={() => setViewingShot(null)}
        >
          <div
            className="relative w-full max-w-lg rounded-2xl bg-[#0F1117] border border-white/15 shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.08]">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white truncate">
                  {viewingShot.movieTitle}
                </h3>
                <p className="text-xs text-slate-400 tabular-nums">
                  {viewingShot.buyerName} · {formatCurrencyINR(viewingShot.amount)} ·{' '}
                  {viewingShot.timeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingShot(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
                aria-label="Close screenshot viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#07080B] flex items-center justify-center">
              <img
                src={viewingShot.url}
                alt={`Payment screenshot for ${viewingShot.movieTitle}`}
                className="max-h-[72vh] w-auto rounded-lg border border-white/10 object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
