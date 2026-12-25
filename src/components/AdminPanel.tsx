import React, { useEffect, useMemo, useState } from 'react';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  MailCheck,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { STARTER_CATALOG } from '../data/starterCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatCurrencyINR,
  formatTimestamp,
  isValidMediaUrl,
  isValidQrCodeUrl,
  isValidUpiId,
  slugifyMovieId,
} from '../lib/validation';
import {
  DEFAULT_PRICE_INR,
  Movie,
  MovieFormInput,
  MovieStream,
  PaymentRequest,
  PaymentSettings,
  PaymentStatus,
  SCHEMA_LIMITS,
} from '../types';

interface AdminPanelProps {
  movies: Movie[];
  paymentSettings: PaymentSettings;
  allRequests: PaymentRequest[];
  onRefreshRequests?: () => void;
}

const EMPTY_FORM: MovieFormInput = {
  title: '',
  synopsis: '',
  genre: 'Thriller',
  duration: '12:00',
  releaseYear: new Date().getFullYear(),
  thumbnailUrl: '/src/assets/images/poster_monsoon_drift_1798210578891.jpg',
  backdropUrl: '',
  trailerUrl: '',
  fullVideoUrl: '',
  downloadUrl: '',
  resolution: '1080p Full HD',
  fileSize: '600 MB',
  price: DEFAULT_PRICE_INR,
  featured: false,
};

export function AdminPanel({ movies, paymentSettings, allRequests }: AdminPanelProps) {
  const { user, isAdmin, isAdminEmail, resendVerificationEmail, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<'requests' | 'clips' | 'settings'>('requests');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Movie form state
  const [form, setForm] = useState<MovieFormInput>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingMovie, setSavingMovie] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Settings form state
  const [upiId, setUpiId] = useState(paymentSettings.upiId);
  const [payeeName, setPayeeName] = useState(paymentSettings.payeeName);
  const [qrCodeUrl, setQrCodeUrl] = useState(paymentSettings.qrCodeUrl || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [processingQr, setProcessingQr] = useState(false);

  useEffect(() => {
    setUpiId(paymentSettings.upiId);
    setPayeeName(paymentSettings.payeeName);
    setQrCodeUrl(paymentSettings.qrCodeUrl || '');
  }, [paymentSettings.upiId, paymentSettings.payeeName, paymentSettings.qrCodeUrl]);
  const stats = useMemo(() => {
    const pending = allRequests.filter((r) => r.status === 'pending').length;
    const approvedRevenue = allRequests
      .filter((r) => r.status === 'approved')
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    return {
      clips: movies.filter((m) => !m.isPreviewOnly).length,
      pending,
      approvedRevenue,
    };
  }, [allRequests, movies]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return allRequests;
    return allRequests.filter((r) => r.status === statusFilter);
  }, [allRequests, statusFilter]);

  if (!isAdminEmail || !user) {
    return (
      <div className="max-w-lg mx-auto px-6 py-24 text-center">
        <AlertCircle className="w-8 h-8 text-rose-400 mx-auto mb-3" />
        <h1 className="font-display text-2xl font-bold text-white">Restricted Admin Area</h1>
        <p className="text-sm text-slate-400 mt-2">
          Sign in with the permanent admin account (veereshbandgar508@gmail.com) to manage clips,
          UPI QR settings, and payment approvals.
        </p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-6 py-24 text-center">
        <MailCheck className="w-8 h-8 text-amber-300 mx-auto mb-3" />
        <h1 className="font-display text-2xl font-bold text-white">Verify Admin Email</h1>
        <p className="text-sm text-slate-400 mt-2">
          You are signed in as {user.email}. Verify your email address (or sign in with Google) to
          unlock admin actions.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={verifyBusy}
            onClick={async () => {
              setVerifyBusy(true);
              try {
                await resendVerificationEmail();
                setFeedback({ type: 'ok', text: 'Verification link sent to your inbox.' });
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

  async function handleApprove(req: PaymentRequest) {
    if (!user) return;
    setFeedback(null);
    setBusyId(req.id);
    try {
      const batch = writeBatch(db);
      const reqRef = doc(db, 'paymentRequests', req.id);
      const unlockRef = doc(db, 'users', req.userId, 'unlockedMovies', req.movieId);

      batch.set(unlockRef, {
        movieId: req.movieId,
        paymentRequestId: req.id,
        grantedBy: user.uid,
        unlockedAt: serverTimestamp(),
      });

      batch.update(reqRef, {
        status: 'approved',
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setFeedback({
        type: 'ok',
        text: `Approved ${req.userEmail} for ${req.movieTitle}. HD access unlocked immediately.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `paymentRequests/${req.id}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(req: PaymentRequest) {
    if (!user) return;
    setFeedback(null);
    setBusyId(req.id);
    try {
      const payload: Record<string, unknown> = {
        status: 'rejected',
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const cleanReason = rejectReason.trim().slice(0, 300);
      if (cleanReason) payload.rejectionReason = cleanReason;

      await updateDoc(doc(db, 'paymentRequests', req.id), payload);
      setRejectingId(null);
      setRejectReason('');
      setFeedback({
        type: 'ok',
        text: `Rejected payment request from ${req.userEmail}.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentRequests/${req.id}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleEditClip(movie: Movie) {
    setFeedback(null);
    setEditingId(movie.id);
    setActiveTab('clips');
    let streamData: MovieStream | null = null;
    try {
      const snap = await getDoc(doc(db, 'movieStreams', movie.id));
      if (snap.exists()) {
        streamData = snap.data() as MovieStream;
      }
    } catch {
      // leave stream inputs empty
    }
    setForm({
      id: movie.id,
      title: movie.title,
      synopsis: movie.synopsis,
      genre: movie.genre,
      duration: movie.duration,
      releaseYear: movie.releaseYear,
      thumbnailUrl: movie.thumbnailUrl,
      backdropUrl: movie.backdropUrl || '',
      trailerUrl: movie.trailerUrl,
      fullVideoUrl: streamData?.fullVideoUrl || '',
      downloadUrl: streamData?.downloadUrl || streamData?.fullVideoUrl || '',
      resolution: streamData?.resolution || '1080p Full HD',
      fileSize: streamData?.fileSize || '600 MB',
      price: movie.price,
      featured: movie.featured,
    });
  }

  async function handleSaveClip(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setFeedback(null);

    if (!form.title.trim()) {
      setFeedback({ type: 'err', text: 'Movie title is required.' });
      return;
    }
    if (!isValidMediaUrl(form.thumbnailUrl)) {
      setFeedback({ type: 'err', text: 'Enter a valid thumbnail URL (https:// or /src/assets/images/...).' });
      return;
    }
    if (form.backdropUrl.trim() && !isValidMediaUrl(form.backdropUrl)) {
      setFeedback({ type: 'err', text: 'Backdrop URL must start with https://, http://, or /src/assets/images/.' });
      return;
    }
    if (!isValidMediaUrl(form.trailerUrl)) {
      setFeedback({ type: 'err', text: 'Enter a valid Trailer Video URL.' });
      return;
    }
    if (!isValidMediaUrl(form.fullVideoUrl)) {
      setFeedback({ type: 'err', text: 'Enter a valid Full HD Video URL.' });
      return;
    }

    const downloadTarget = form.downloadUrl.trim() || form.fullVideoUrl.trim();
    if (!isValidMediaUrl(downloadTarget)) {
      setFeedback({ type: 'err', text: 'Enter a valid Download URL.' });
      return;
    }

    const parsedPrice = Number(form.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 100000) {
      setFeedback({ type: 'err', text: 'Price must be between ₹1 and ₹1,00,000.' });
      return;
    }

    const parsedYear = Number(form.releaseYear);
    if (!Number.isFinite(parsedYear) || parsedYear < 1900 || parsedYear > 2100) {
      setFeedback({ type: 'err', text: 'Release year must be between 1900 and 2100.' });
      return;
    }

    setSavingMovie(true);
    try {
      const movieId = editingId || slugifyMovieId(form.title);
      const batch = writeBatch(db);
      const movieRef = doc(db, 'movies', movieId);
      const streamRef = doc(db, 'movieStreams', movieId);

      const moviePayload: Record<string, unknown> = {
        title: form.title.trim().slice(0, 120),
        synopsis: (form.synopsis.trim() || 'Stream this exclusive movie clip in Full HD.').slice(0, 800),
        genre: (form.genre.trim() || 'Drama').slice(0, 40),
        duration: (form.duration.trim() || '12:00').slice(0, 24),
        releaseYear: parsedYear,
        thumbnailUrl: form.thumbnailUrl.trim(),
        trailerUrl: form.trailerUrl.trim(),
        price: parsedPrice,
        featured: Boolean(form.featured),
        updatedAt: serverTimestamp(),
      };
      if (form.backdropUrl.trim()) {
        moviePayload.backdropUrl = form.backdropUrl.trim();
      }

      if (editingId) {
        batch.update(movieRef, moviePayload);
        batch.update(streamRef, {
          fullVideoUrl: form.fullVideoUrl.trim(),
          downloadUrl: downloadTarget,
          resolution: (form.resolution.trim() || '1080p Full HD').slice(0, 32),
          fileSize: (form.fileSize.trim() || '600 MB').slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      } else {
        moviePayload.createdBy = user.uid;
        moviePayload.createdAt = serverTimestamp();
        batch.set(movieRef, moviePayload);
        batch.set(streamRef, {
          movieId,
          fullVideoUrl: form.fullVideoUrl.trim(),
          downloadUrl: downloadTarget,
          resolution: (form.resolution.trim() || '1080p Full HD').slice(0, 32),
          fileSize: (form.fileSize.trim() || '600 MB').slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setForm(EMPTY_FORM);
      setEditingId(null);
      setFeedback({
        type: 'ok',
        text: editingId ? 'Movie clip updated successfully.' : 'New movie clip published to catalog.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'movies');
    } finally {
      setSavingMovie(false);
    }
  }

  async function handleDeleteClip(movie: Movie) {
    setFeedback(null);
    setBusyId(movie.id);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'movies', movie.id));
      batch.delete(doc(db, 'movieStreams', movie.id));
      await batch.commit();
      if (editingId === movie.id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      setFeedback({ type: 'ok', text: `Deleted "${movie.title}" from catalog.` });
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
          duration: item.movie.duration,
          releaseYear: item.movie.releaseYear,
          thumbnailUrl: item.movie.thumbnailUrl,
          trailerUrl: item.movie.trailerUrl,
          price: item.movie.price,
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
      setFeedback({
        type: 'ok',
        text: 'Published all 5 starter movie clips and protected Full HD streams.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'movies');
    } finally {
      setSeeding(false);
    }
  }

  function handleQrFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'err', text: 'Please select a PNG, JPG, or WebP QR code image.' });
      return;
    }
    setProcessingQr(true);
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 560;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setProcessingQr(false);
          setFeedback({ type: 'err', text: 'Could not process image in browser.' });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', 0.88);
        if (dataUrl.length > SCHEMA_LIMITS.qrCodeUrl.max) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (dataUrl.length > SCHEMA_LIMITS.qrCodeUrl.max) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (!isValidQrCodeUrl(dataUrl)) {
          setFeedback({
            type: 'err',
            text: 'Image is too large after compression. Try a smaller cropped QR screenshot.',
          });
        } else {
          setQrCodeUrl(dataUrl);
          setFeedback({
            type: 'ok',
            text: 'QR code image ready. Click "Save UPI Settings" to publish it.',
          });
        }
        setProcessingQr(false);
      };
      img.onerror = () => {
        setProcessingQr(false);
        setFeedback({ type: 'err', text: 'Could not read that image file.' });
      };
      img.src = String(reader.result);
    };
    reader.onerror = () => {
      setProcessingQr(false);
      setFeedback({ type: 'err', text: 'Failed to read selected file.' });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!isValidUpiId(upiId)) {
      setFeedback({ type: 'err', text: 'Enter a valid UPI ID (e.g., name@okaxis).' });
      return;
    }
    if (!payeeName.trim()) {
      setFeedback({ type: 'err', text: 'Payee name is required.' });
      return;
    }
    const cleanQr = qrCodeUrl.trim();
    if (cleanQr && !isValidQrCodeUrl(cleanQr)) {
      setFeedback({
        type: 'err',
        text: 'QR code must be a valid HTTPS image URL or uploaded PNG/JPG/WebP image under 300 KB.',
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
      if (cleanQr) {
        payload.qrCodeUrl = cleanQr;
      }
      await setDoc(doc(db, 'settings', 'payment'), payload);
      setFeedback({
        type: 'ok',
        text: 'UPI ID and QR code settings updated across the checkout modal.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/payment');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-8">
      {/* Header & KPI strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Admin Console
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Verify UPI UTR payments, unlock HD downloads, and publish movie clips.
          </p>
        </div>

        {stats.clips === 0 && (
          <button
            type="button"
            onClick={handleSeedStarterCatalog}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
            Publish Starter Catalog (5 Clips)
          </button>
        )}
      </div>

      {/* 3-Metric Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-white/[0.08] py-6">
        <div>
          <p className="text-xs text-slate-400">Published Clips</p>
          <p className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
            {stats.clips}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Pending Payment Requests</p>
          <p className="font-display text-3xl font-bold text-amber-300 mt-1 tabular-nums">
            {stats.pending}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Approved Revenue</p>
          <p className="font-display text-3xl font-bold text-emerald-300 mt-1 tabular-nums">
            {formatCurrencyINR(stats.approvedRevenue)}
          </p>
        </div>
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

      {/* Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0F1117] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'requests' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Payment Requests ({stats.pending})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('clips')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'clips' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Manage Clips ({stats.clips})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'settings' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          UPI Settings
        </button>
      </div>

      {/* Tab 1: Payment Requests */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                  statusFilter === status
                    ? 'bg-white text-slate-950'
                    : 'bg-[#0F1117] border border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          {filteredRequests.length === 0 ? (
            <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center text-sm text-slate-400">
              No {statusFilter === 'all' ? '' : statusFilter} payment requests found.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl bg-[#0F1117] border border-white/[0.08]">
              <table className="w-full text-left text-sm min-w-[820px]">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">User Email</th>
                    <th className="py-3.5 px-5 font-medium">Clip</th>
                    <th className="py-3.5 px-5 font-medium">UTR Number</th>
                    <th className="py-3.5 px-5 font-medium">Amount</th>
                    <th className="py-3.5 px-5 font-medium">Submitted</th>
                    <th className="py-3.5 px-5 font-medium">Status</th>
                    <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredRequests.map((req) => (
                    <React.Fragment key={req.id}>
                      <tr className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-4 px-5">
                          <p className="text-white font-medium">{req.userEmail}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{req.userName}</p>
                        </td>
                        <td className="py-4 px-5 text-slate-200">{req.movieTitle}</td>
                        <td className="py-4 px-5 font-mono text-xs text-slate-100 tabular-nums tracking-wider">
                          {req.utrNumber}
                        </td>
                        <td className="py-4 px-5 text-slate-200 tabular-nums">
                          {formatCurrencyINR(req.amount)}
                        </td>
                        <td className="py-4 px-5 text-xs text-slate-400 tabular-nums">
                          {formatTimestamp(req.createdAt)}
                        </td>
                        <td className="py-4 px-5">
                          {req.status === 'pending' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                              <Clock className="w-3.5 h-3.5" />
                              Pending
                            </span>
                          )}
                          {req.status === 'approved' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approved
                            </span>
                          )}
                          {req.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-300">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Rejected
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-5 text-right">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleApprove(req)}
                                disabled={busyId === req.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {busyId === req.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(rejectingId === req.id ? null : req.id);
                                  setRejectReason('');
                                }}
                                disabled={busyId === req.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">Reviewed</span>
                          )}
                        </td>
                      </tr>
                      {rejectingId === req.id && (
                        <tr className="bg-[#0B0D12]">
                          <td colSpan={7} className="px-5 py-4">
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                              <input
                                type="text"
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Optional reason shown to user (e.g., UTR not found in bank statement)"
                                maxLength={300}
                                className="flex-1 px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-500"
                              />
                              <button
                                type="button"
                                onClick={() => handleReject(req)}
                                disabled={busyId === req.id}
                                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Confirm Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectingId(null)}
                                className="px-3 py-2 rounded-lg bg-white/[0.06] text-slate-300 text-xs font-medium cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Add / Manage Movie Clips */}
      {activeTab === 'clips' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Add/Edit Form */}
          <form
            onSubmit={handleSaveClip}
            className="lg:col-span-5 rounded-xl bg-[#0F1117] border border-white/[0.08] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">
                {editingId ? 'Edit Movie Clip' : 'Add New Movie Clip'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(EMPTY_FORM);
                  }}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-title">
                  Title
                </label>
                <input
                  id="clip-title"
                  type="text"
                  required
                  maxLength={120}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Monsoon Drift"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-genre">
                    Genre
                  </label>
                  <input
                    id="clip-genre"
                    type="text"
                    required
                    maxLength={40}
                    value={form.genre}
                    onChange={(e) => setForm((f) => ({ ...f, genre: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-duration">
                    Duration
                  </label>
                  <input
                    id="clip-duration"
                    type="text"
                    required
                    maxLength={24}
                    value={form.duration}
                    onChange={(e) => setForm((f) => ({ ...f, duration: e.target.value }))}
                    placeholder="14:20"
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-price">
                    Price (₹)
                  </label>
                  <input
                    id="clip-price"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-synopsis">
                  Synopsis
                </label>
                <textarea
                  id="clip-synopsis"
                  rows={2}
                  required
                  maxLength={800}
                  value={form.synopsis}
                  onChange={(e) => setForm((f) => ({ ...f, synopsis: e.target.value }))}
                  placeholder="Short description shown on the Watch page..."
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-thumb">
                  Thumbnail URL (Poster 3:4)
                </label>
                <input
                  id="clip-thumb"
                  type="text"
                  required
                  maxLength={500}
                  value={form.thumbnailUrl}
                  onChange={(e) => setForm((f) => ({ ...f, thumbnailUrl: e.target.value }))}
                  placeholder="https://... or /src/assets/images/..."
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-trailer">
                  Trailer Video URL (MP4 or YouTube)
                </label>
                <input
                  id="clip-trailer"
                  type="text"
                  required
                  maxLength={500}
                  value={form.trailerUrl}
                  onChange={(e) => setForm((f) => ({ ...f, trailerUrl: e.target.value }))}
                  placeholder="https://example.com/trailer.mp4"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-full">
                  Full HD Video URL (Protected)
                </label>
                <input
                  id="clip-full"
                  type="text"
                  required
                  maxLength={500}
                  value={form.fullVideoUrl}
                  onChange={(e) => setForm((f) => ({ ...f, fullVideoUrl: e.target.value }))}
                  placeholder="https://example.com/full-hd.mp4"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-download">
                  Download URL (Optional, defaults to Full HD URL)
                </label>
                <input
                  id="clip-download"
                  type="text"
                  maxLength={500}
                  value={form.downloadUrl}
                  onChange={(e) => setForm((f) => ({ ...f, downloadUrl: e.target.value }))}
                  placeholder="https://example.com/download-hd.mp4"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-year">
                    Year
                  </label>
                  <input
                    id="clip-year"
                    type="number"
                    min={1900}
                    max={2100}
                    value={form.releaseYear}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, releaseYear: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-res">
                    Quality
                  </label>
                  <input
                    id="clip-res"
                    type="text"
                    maxLength={32}
                    value={form.resolution}
                    onChange={(e) => setForm((f) => ({ ...f, resolution: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="clip-size">
                    File Size
                  </label>
                  <input
                    id="clip-size"
                    type="text"
                    maxLength={32}
                    value={form.fileSize}
                    onChange={(e) => setForm((f) => ({ ...f, fileSize: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm((f) => ({ ...f, featured: e.target.checked }))}
                  className="rounded border-white/20 bg-[#07080B] accent-[#2563EB]"
                />
                Feature this clip in the hero spotlight
              </label>
            </div>

            <button
              type="submit"
              disabled={savingMovie}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {savingMovie ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              {editingId ? 'Save Changes' : 'Publish Movie Clip'}
            </button>
          </form>

          {/* Existing Clips List */}
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">
              Live Catalog ({stats.clips})
            </h2>

            {stats.clips === 0 ? (
              <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-8 text-center space-y-4">
                <p className="text-sm text-slate-400">
                  Your Firestore catalog is empty. Add a movie clip using the form or publish the 5
                  starter clips with generated artwork in one click.
                </p>
                <button
                  type="button"
                  onClick={handleSeedStarterCatalog}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
                  Publish Starter Catalog (5 Clips)
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-xl bg-[#0F1117] border border-white/[0.08] overflow-hidden">
                {movies
                  .filter((m) => !m.isPreviewOnly)
                  .map((movie) => (
                    <div
                      key={movie.id}
                      className="flex items-center gap-4 p-4 hover:bg-white/[0.02] transition-colors"
                    >
                      <img
                        src={movie.thumbnailUrl}
                        alt={movie.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-16 rounded-md object-cover bg-[#161B29] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">
                          {movie.title}
                          {movie.featured ? ' · Featured' : ''}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5 tabular-nums truncate">
                          {movie.genre} · {movie.duration} · {formatCurrencyINR(movie.price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditClip(movie)}
                          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                          aria-label={`Edit ${movie.title}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClip(movie)}
                          disabled={busyId === movie.id}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          aria-label={`Delete ${movie.title}`}
                        >
                          {busyId === movie.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: UPI Settings & QR Upload */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-2xl rounded-xl bg-[#0F1117] border border-white/[0.08] p-6 space-y-6"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              UPI Payment & QR Code Settings
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Upload your own UPI QR code image and set your UPI ID. If no image is uploaded,
              CineVault automatically generates a scannable QR code from your UPI ID.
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
                  placeholder="veereshbandgar@okaxis"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 font-mono text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5" htmlFor="setting-payee">
                  Display Payee Name
                </label>
                <input
                  id="setting-payee"
                  type="text"
                  required
                  maxLength={80}
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="CineVault Studios"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5" htmlFor="setting-qr-url">
                  Custom QR Image URL (optional)
                </label>
                <input
                  id="setting-qr-url"
                  type="text"
                  value={qrCodeUrl.startsWith('data:') ? '' : qrCodeUrl}
                  onChange={(e) => setQrCodeUrl(e.target.value)}
                  placeholder="https://... or upload below"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 font-mono text-xs text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            {/* QR Code Upload & Live Preview */}
            <div className="flex flex-col items-center rounded-xl bg-[#07080B] border border-white/[0.08] p-5 text-center space-y-4">
              {qrCodeUrl ? (
                <div className="p-2.5 rounded-xl bg-white shadow-lg">
                  <img
                    src={qrCodeUrl}
                    alt="Uploaded UPI QR Code"
                    className="w-40 h-40 object-contain"
                  />
                </div>
              ) : (
                <div className="w-44 h-44 rounded-xl border border-dashed border-white/15 flex flex-col items-center justify-center p-4 text-slate-500">
                  <Upload className="w-6 h-6 mb-2" />
                  <p className="text-xs leading-relaxed">
                    No custom QR uploaded. Checkout uses auto-generated QR from your UPI ID.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors cursor-pointer">
                  {processingQr ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {qrCodeUrl ? 'Replace QR Image' : 'Upload UPI QR Code'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleQrFileChange}
                    className="hidden"
                  />
                </label>

                {qrCodeUrl && (
                  <button
                    type="button"
                    onClick={() => setQrCodeUrl('')}
                    className="px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-200 transition-colors cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings || processingQr}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
            Save UPI Settings
          </button>
        </form>
      )}
    </div>
  );
}
