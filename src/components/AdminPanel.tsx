import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  AlertCircle,
  Bell,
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
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  getNotificationPermission,
  requestNotificationPermission,
  triggerDeviceVibration,
} from '../lib/notifications';
import {
  compressImageFileToDataUrl,
  formatBytes,
  formatCurrencyINR,
  formatTimestamp,
  isValidMediaUrl,
  isValidQrCodeUrl,
  isValidThumbnailUrl,
  isValidUpiId,
  slugifyMovieId,
} from '../lib/validation';
import {
  DEFAULT_PRICE_INR,
  MAX_UPLOAD_BYTES,
  Movie,
  MovieFormInput,
  MovieStream,
  PaymentRequest,
  PaymentSettings,
  PaymentStatus,
  PublicStats,
  UserProfile,
} from '../types';

interface AdminPanelProps {
  movies: Movie[];
  paymentSettings: PaymentSettings;
  allRequests: PaymentRequest[];
  publicStats: PublicStats;
  activeOnline: number;
}

const EMPTY_FORM: MovieFormInput = {
  title: '',
  synopsis: '',
  genre: 'Thriller',
  language: 'Hindi',
  duration: '2h 15m',
  releaseYear: new Date().getFullYear(),
  thumbnailUrl: '/src/assets/images/poster_monsoon_drift_1798210578891.jpg',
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

type AdminTab = 'requests' | 'sales' | 'users' | 'clips' | 'settings';

export function AdminPanel({
  movies,
  paymentSettings,
  allRequests,
  publicStats,
  activeOnline,
}: AdminPanelProps) {
  const { user, isAdmin, isAdminEmail, resendVerificationEmail, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('requests');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Notification permission state
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    () => getNotificationPermission(),
  );

  // Registered Users state
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Movie form & floating + modal state
  const [form, setForm] = useState<MovieFormInput>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [movieModalOpen, setMovieModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savingMovie, setSavingMovie] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [thumbBusy, setThumbBusy] = useState(false);

  // Video upload progress bars
  const [previewUpload, setPreviewUpload] = useState<{ pct: number; label: string } | null>(null);
  const [movieUpload, setMovieUpload] = useState<{ pct: number; label: string } | null>(null);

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

  // Load registered users list when Admin opens Users tab (or once on mount)
  useEffect(() => {
    if (!isAdmin || activeTab !== 'users') return;
    let active = true;
    async function loadUsers() {
      setLoadingUsers(true);
      try {
        const snap = await getDocs(query(collection(db, 'users'), limit(200)));
        if (!active) return;
        const rows = snap.docs.map((d) => d.data() as UserProfile);
        rows.sort((a, b) => {
          const aMs = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
        setUsersList(rows);
      } catch (err) {
        if (active) {
          handleFirestoreError(err, OperationType.LIST, 'users');
        }
      } finally {
        if (active) setLoadingUsers(false);
      }
    }
    void loadUsers();
    return () => {
      active = false;
    };
  }, [isAdmin, activeTab]);

  const approvedRequests = useMemo(
    () => allRequests.filter((r) => r.status === 'approved'),
    [allRequests],
  );

  const stats = useMemo(() => {
    const pending = allRequests.filter((r) => r.status === 'pending').length;
    const approvedRevenue = approvedRequests.reduce(
      (sum, r) => sum + (Number(r.amount) || 0),
      0,
    );
    return {
      clips: movies.filter((m) => !m.isPreviewOnly).length,
      pending,
      approvedCount: approvedRequests.length,
      approvedRevenue,
    };
  }, [allRequests, approvedRequests, movies]);

  const movieSalesBreakdown = useMemo(() => {
    const map = new Map<string, { title: string; units: number; revenue: number }>();
    movies
      .filter((m) => !m.isPreviewOnly)
      .forEach((m) => {
        map.set(m.id, { title: m.title, units: 0, revenue: 0 });
      });
    approvedRequests.forEach((req) => {
      const prev = map.get(req.movieId) || { title: req.movieTitle, units: 0, revenue: 0 };
      prev.units += 1;
      prev.revenue += Number(req.amount) || 0;
      map.set(req.movieId, prev);
    });
    return Array.from(map.entries())
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [movies, approvedRequests]);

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
          Sign in with the permanent admin account (veereshbandgar508@gmail.com) to manage movies,
          UPI QR settings, analytics, and payment approvals.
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

  async function handleEnableAlerts() {
    const result = await requestNotificationPermission();
    setNotifPermission(result);
    triggerDeviceVibration([200, 100, 200]);
    if (result === 'granted') {
      setFeedback({
        type: 'ok',
        text: 'Payment alerts enabled with browser notifications and device vibration.',
      });
    } else if (result === 'denied') {
      setFeedback({
        type: 'err',
        text: 'Browser notifications were blocked. Enable notifications in your browser site settings.',
      });
    }
  }

  async function handleAccept(req: PaymentRequest) {
    if (!user) return;
    setFeedback(null);
    setBusyId(req.id);
    try {
      const statsRef = doc(db, 'stats', 'public');
      let statsExists = false;
      try {
        const snap = await getDoc(statsRef);
        statsExists = snap.exists();
      } catch {
        statsExists = false;
      }

      const unlockRef = doc(db, 'users', req.userId, 'unlockedMovies', req.movieId);
      let alreadyUnlockedDoc = false;
      try {
        const unlockSnap = await getDoc(unlockRef);
        alreadyUnlockedDoc = unlockSnap.exists();
      } catch {
        alreadyUnlockedDoc = false;
      }

      const batch = writeBatch(db);
      const reqRef = doc(db, 'paymentRequests', req.id);
      const movieRef = doc(db, 'movies', req.movieId);

      if (!alreadyUnlockedDoc) {
        batch.set(unlockRef, {
          movieId: req.movieId,
          paymentRequestId: req.id,
          grantedBy: user.uid,
          unlockedAt: serverTimestamp(),
        });
      }

      batch.update(reqRef, {
        status: 'approved',
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(movieRef, {
        soldCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      if (statsExists) {
        batch.update(statsRef, {
          totalSold: increment(1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(statsRef, {
          totalUsers: Math.max(1, publicStats.totalUsers),
          totalSold: 1,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setFeedback({
        type: 'ok',
        text: `Accepted ${req.userEmail} for ${req.movieTitle}. Unlocked instantly in their Library!`,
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

      const batch = writeBatch(db);
      batch.update(doc(db, 'paymentRequests', req.id), payload);
      if (req.autoUnlocked) {
        batch.delete(doc(db, 'users', req.userId, 'unlockedMovies', req.movieId));
      }
      await batch.commit();
      setRejectingId(null);
      setRejectReason('');
      setFeedback({
        type: 'ok',
        text: req.autoUnlocked
          ? `Rejected payment & revoked access for ${req.userEmail}.`
          : `Rejected payment request from ${req.userEmail}.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentRequests/${req.id}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleThumbnailUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setThumbBusy(true);
    setFeedback(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 640);
      setForm((f) => ({ ...f, thumbnailUrl: dataUrl }));
      setFeedback({ type: 'ok', text: 'Thumbnail image ready.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to process thumbnail image.',
      });
    } finally {
      setThumbBusy(false);
      e.target.value = '';
    }
  }

  function handleVideoUpload(e: React.ChangeEvent<HTMLInputElement>, target: 'preview' | 'full') {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setFeedback(null);

    if (!file.type.startsWith('video/')) {
      setFeedback({ type: 'err', text: 'Please select a valid MP4, WebM, or MOV video file.' });
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setFeedback({
        type: 'err',
        text: `File is ${formatBytes(file.size)}. Maximum allowed upload size is 1 GB.`,
      });
      return;
    }

    const setter = target === 'preview' ? setPreviewUpload : setMovieUpload;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageRef = ref(storage, `movies/${target}/${Date.now()}_${safeName}`);
    const uploadTask = uploadBytesResumable(storageRef, file);

    setter({ pct: 0, label: `0% · ${formatBytes(0)} / ${formatBytes(file.size)}` });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        setter({
          pct,
          label: `${pct}% · ${formatBytes(snapshot.bytesTransferred)} / ${formatBytes(snapshot.totalBytes)}`,
        });
      },
      (err) => {
        setter(null);
        console.error('Storage upload error:', err);
        setFeedback({
          type: 'err',
          text: 'Direct video upload requires Firebase Storage to be enabled in Firebase Console (Storage → Get Started). You can also paste any high-speed HTTPS MP4 link right below.',
        });
      },
      async () => {
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          if (target === 'preview') {
            setForm((f) => ({ ...f, trailerUrl: url }));
          } else {
            setForm((f) => ({
              ...f,
              fullVideoUrl: url,
              downloadUrl: f.downloadUrl || url,
              fileSize: formatBytes(file.size),
            }));
          }
          setFeedback({
            type: 'ok',
            text:
              target === 'preview'
                ? '15-second preview video uploaded successfully.'
                : `Full movie uploaded (${formatBytes(file.size)}).`,
          });
        } catch {
          setFeedback({ type: 'err', text: 'Upload finished but could not retrieve download URL.' });
        } finally {
          setter(null);
        }
      },
    );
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
      language: movie.language === 'Kannada' ? 'Kannada' : 'Hindi',
      duration: movie.duration,
      releaseYear: movie.releaseYear,
      thumbnailUrl: movie.thumbnailUrl,
      backdropUrl: movie.backdropUrl || '',
      trailerUrl: movie.trailerUrl,
      fullVideoUrl: streamData?.fullVideoUrl || '',
      downloadUrl: streamData?.downloadUrl || streamData?.fullVideoUrl || '',
      resolution: streamData?.resolution || '1080p Full HD',
      fileSize: streamData?.fileSize || '850 MB',
      price: movie.price,
      aspectRatio: movie.aspectRatio || '16:9',
      featured: movie.featured,
    });
    setMovieModalOpen(true);
  }

  function handleOpenNewMovieModal() {
    setFeedback(null);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setMovieModalOpen(true);
  }

  async function handleSaveClip(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setFeedback(null);

    if (!form.title.trim()) {
      setFeedback({ type: 'err', text: 'Movie title is required.' });
      return;
    }
    if (!isValidThumbnailUrl(form.thumbnailUrl)) {
      setFeedback({ type: 'err', text: 'Enter a valid thumbnail URL or upload a poster image.' });
      return;
    }
    if (form.backdropUrl.trim() && !isValidThumbnailUrl(form.backdropUrl)) {
      setFeedback({ type: 'err', text: 'Backdrop URL must be a valid image link.' });
      return;
    }
    if (!isValidMediaUrl(form.trailerUrl)) {
      setFeedback({ type: 'err', text: 'Enter a valid 15-Second Preview Video URL.' });
      return;
    }
    if (!isValidMediaUrl(form.fullVideoUrl)) {
      setFeedback({ type: 'err', text: 'Enter a valid Full Movie Video URL.' });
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
        synopsis: (form.synopsis.trim() || 'Watch the 15s preview and unlock full HD download.').slice(0, 800),
        genre: (form.genre.trim() || 'Drama').slice(0, 40),
        language: form.language,
        duration: (form.duration.trim() || '2h 00m').slice(0, 24),
        releaseYear: parsedYear,
        thumbnailUrl: form.thumbnailUrl.trim(),
        trailerUrl: form.trailerUrl.trim(),
        price: parsedPrice,
        aspectRatio: form.aspectRatio,
        featured: Boolean(form.featured),
        updatedAt: serverTimestamp(),
      };
      if (form.backdropUrl.trim()) {
        moviePayload.backdropUrl = form.backdropUrl.trim();
      }

      if (editingId) {
        batch.update(movieRef, moviePayload);
        batch.set(
          streamRef,
          {
            movieId,
            fullVideoUrl: form.fullVideoUrl.trim(),
            downloadUrl: downloadTarget,
            resolution: (form.resolution.trim() || '720p HD').slice(0, 32),
            fileSize: (form.fileSize.trim() || '850 MB').slice(0, 32),
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        moviePayload.soldCount = 0;
        moviePayload.createdBy = user.uid;
        moviePayload.createdAt = serverTimestamp();
        batch.set(movieRef, moviePayload);
        batch.set(streamRef, {
          movieId,
          fullVideoUrl: form.fullVideoUrl.trim(),
          downloadUrl: downloadTarget,
          resolution: (form.resolution.trim() || '720p HD').slice(0, 32),
          fileSize: (form.fileSize.trim() || '850 MB').slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setForm(EMPTY_FORM);
      setEditingId(null);
      setMovieModalOpen(false);
      setActiveTab('clips');
      setFeedback({
        type: 'ok',
        text: editingId ? 'Movie updated successfully.' : 'New movie published to catalog.',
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
        setMovieModalOpen(false);
      }
      setConfirmDeleteId(null);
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
      setFeedback({
        type: 'ok',
        text: 'Published 5 starter movies with 16:9 & 9:16 ratios and 720p HD streams.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'movies');
    } finally {
      setSeeding(false);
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
      setFeedback({
        type: 'ok',
        text: 'QR code image ready. Click "Save UPI Settings" to publish it.',
      });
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
      setFeedback({ type: 'err', text: 'Enter a valid UPI ID (e.g., veereshbandgar@okaxis).' });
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
        text: 'QR code must be a valid HTTPS URL or uploaded image under 300 KB.',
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
        text: 'FamPay/UPI ID and QR code updated across the checkout modal.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/payment');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Admin Panel
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Upload movies up to 1 GB, configure FamPay/UPI QR, track users & sales, and accept
            payments instantly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleEnableAlerts()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1117] hover:bg-[#1A1F2E] border border-white/10 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5 text-blue-400" />
              {notifPermission === 'granted' ? 'Payment Alerts On' : 'Enable Payment Alerts'}
            </button>
          )}

          {stats.clips === 0 && (
            <button
              type="button"
              onClick={() => void handleSeedStarterCatalog()}
              disabled={seeding}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              Publish Starter Catalog (5 Movies)
            </button>
          )}
        </div>
      </div>

      {/* Live Admin Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-white/[0.08] py-5">
        <div>
          <p className="text-xs text-slate-400">App Downloads / Users</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-white mt-1 tabular-nums">
            {publicStats.totalUsers}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Active Users Online</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-emerald-300 mt-1 tabular-nums">
            {Math.max(1, activeOnline)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Pending Payments</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-amber-300 mt-1 tabular-nums">
            {stats.pending}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Total Revenue Earned</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-blue-300 mt-1 tabular-nums">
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
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0F1117] border border-white/[0.08] overflow-x-auto">
        {(
          [
            { id: 'requests', label: `Payments (${stats.pending})` },
            { id: 'sales', label: 'Movie Sales' },
            { id: 'users', label: 'User List' },
            { id: 'clips', label: `Manage Clips (${stats.clips})` },
            { id: 'settings', label: 'UPI & QR' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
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
                {status === 'approved' ? 'Accepted' : status}
              </button>
            ))}
          </div>

          {filteredRequests.length === 0 ? (
            <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center text-sm text-slate-400">
              No {statusFilter === 'all' ? '' : statusFilter} payment requests found.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl bg-[#0F1117] border border-white/[0.08]">
              <table className="w-full text-left text-sm min-w-[880px]">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">Buyer</th>
                    <th className="py-3.5 px-5 font-medium">Movie</th>
                    <th className="py-3.5 px-5 font-medium">Buyer UPI / UTR</th>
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
                          <p className="text-white font-medium">{req.userName}</p>
                          <p className="text-xs text-slate-400 mt-0.5">{req.userEmail}</p>
                        </td>
                        <td className="py-4 px-5 text-slate-200">{req.movieTitle}</td>
                        <td className="py-4 px-5">
                          <p className="font-mono text-xs text-slate-100 tabular-nums">
                            {req.utrNumber}
                          </p>
                          {req.payerUpiId && (
                            <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                              {req.payerUpiId}
                            </p>
                          )}
                        </td>
                        <td className="py-4 px-5 text-slate-200 tabular-nums font-semibold">
                          {formatCurrencyINR(req.amount)}
                        </td>
                        <td className="py-4 px-5 text-xs text-slate-400 tabular-nums">
                          {formatTimestamp(req.createdAt)}
                        </td>
                        <td className="py-4 px-5">
                          {req.status === 'pending' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                              <Clock className="w-3.5 h-3.5" />
                              {req.autoUnlocked ? 'Auto-Unlocked · Audit' : 'Pending'}
                            </span>
                          )}
                          {req.status === 'approved' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Accepted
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
                                onClick={() => void handleAccept(req)}
                                disabled={busyId === req.id}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {busyId === req.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                Accept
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
                            <span className="text-xs text-slate-500">Completed</span>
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
                                placeholder="Optional reason shown to user (e.g., UTR not matched)"
                                maxLength={300}
                                className="flex-1 px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-500"
                              />
                              <button
                                type="button"
                                onClick={() => void handleReject(req)}
                                disabled={busyId === req.id}
                                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {req.autoUnlocked ? 'Reject & Revoke' : 'Confirm Reject'}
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

      {/* Tab 2: Movie Sales Breakdown */}
      {activeTab === 'sales' && (
        <div className="space-y-8">
          <section className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">
              Revenue per Movie
            </h2>
            <div className="overflow-x-auto rounded-xl bg-[#0F1117] border border-white/[0.08]">
              <table className="w-full text-left text-sm min-w-[540px]">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">Movie</th>
                    <th className="py-3.5 px-5 font-medium">Copies Sold</th>
                    <th className="py-3.5 px-5 font-medium text-right">Total Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {movieSalesBreakdown.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 text-white font-medium">{row.title}</td>
                      <td className="py-3.5 px-5 text-slate-300 tabular-nums">{row.units}</td>
                      <td className="py-3.5 px-5 text-emerald-300 font-semibold tabular-nums text-right">
                        {formatCurrencyINR(row.revenue)}
                      </td>
                    </tr>
                  ))}
                  {movieSalesBreakdown.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-8 px-5 text-center text-slate-400">
                        No movie sales recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">
              Detailed Buyer Ledger ({approvedRequests.length})
            </h2>
            <div className="overflow-x-auto rounded-xl bg-[#0F1117] border border-white/[0.08]">
              <table className="w-full text-left text-sm min-w-[780px]">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">Buyer Name</th>
                    <th className="py-3.5 px-5 font-medium">Email ID</th>
                    <th className="py-3.5 px-5 font-medium">UPI ID / Ref</th>
                    <th className="py-3.5 px-5 font-medium">Movie Bought</th>
                    <th className="py-3.5 px-5 font-medium">Amount</th>
                    <th className="py-3.5 px-5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {approvedRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 text-white font-medium">{req.userName}</td>
                      <td className="py-3.5 px-5 text-slate-300">{req.userEmail}</td>
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-300">
                        {req.payerUpiId || req.utrNumber}
                      </td>
                      <td className="py-3.5 px-5 text-slate-200">{req.movieTitle}</td>
                      <td className="py-3.5 px-5 text-emerald-300 font-semibold tabular-nums">
                        {formatCurrencyINR(req.amount)}
                      </td>
                      <td className="py-3.5 px-5 text-xs text-slate-400 tabular-nums">
                        {formatTimestamp(req.reviewedAt || req.createdAt)}
                      </td>
                    </tr>
                  ))}
                  {approvedRequests.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 px-5 text-center text-slate-400">
                        Accepted purchases will appear here automatically.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Tab 3: Registered User List */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">
            Registered Users ({usersList.length})
          </h2>
          {loadingUsers ? (
            <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center text-slate-400 text-sm">
              Loading registered users...
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl bg-[#0F1117] border border-white/[0.08]">
              <table className="w-full text-left text-sm min-w-[560px]">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">Name</th>
                    <th className="py-3.5 px-5 font-medium">Email ID</th>
                    <th className="py-3.5 px-5 font-medium">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {usersList.map((u) => (
                    <tr key={u.uid} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 text-white font-medium">{u.displayName}</td>
                      <td className="py-3.5 px-5 text-slate-300">{u.email}</td>
                      <td className="py-3.5 px-5 text-xs text-slate-400 tabular-nums">
                        {formatTimestamp(u.createdAt)}
                      </td>
                    </tr>
                  ))}
                  {usersList.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-8 px-5 text-center text-slate-400">
                        No registered users found yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Manage Clips */}
      {activeTab === 'clips' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">
                Manage Clips ({stats.clips})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Use the + button to upload a new Hindi or Kannada movie, or Edit / Delete existing
                titles below.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenNewMovieModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add New Movie
            </button>
          </div>

          {stats.clips === 0 ? (
            <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center space-y-4">
              <p className="text-sm text-slate-400">
                Your Firestore catalog is empty. Tap the &ldquo;+&rdquo; button to upload a movie or
                publish the 5 starter movies (Hindi &amp; Kannada) in one click.
              </p>
              <button
                type="button"
                onClick={() => void handleSeedStarterCatalog()}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
                Publish Starter Catalog (5 Movies)
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-xl bg-[#0F1117] border border-white/[0.08] overflow-hidden">
              {movies
                .filter((m) => !m.isPreviewOnly)
                .map((movie) => (
                  <div
                    key={movie.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="flex items-center gap-4 flex-1 min-w-0">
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
                          {movie.language ? `${movie.language} · ` : ''}
                          {movie.genre} · {movie.duration} · {movie.aspectRatio || '16:9'} · Sold:{' '}
                          {movie.soldCount ?? 0} · {formatCurrencyINR(movie.price)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                      <button
                        type="button"
                        onClick={() => void handleEditClip(movie)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/10 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit / Re-upload
                      </button>

                      {confirmDeleteId === movie.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteClip(movie)}
                            disabled={busyId === movie.id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {busyId === movie.id && <Loader2 className="w-3 h-3 animate-spin" />}
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] text-xs text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(movie.id)}
                          disabled={busyId === movie.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/30 text-xs font-medium text-rose-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 5: UPI & QR Settings */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-2xl rounded-xl bg-[#0F1117] border border-white/[0.08] p-6 space-y-6"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              FamPay / UPI QR Code Settings
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Upload your FamPay or UPI QR code image and configure your UPI ID (default:
              veereshbandgar@okaxis). Dynamic deep-link payment buttons automatically pre-fill each
              movie&apos;s exact price.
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
                  placeholder="CineVault"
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
                  placeholder="https://... or upload on the right"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/10 font-mono text-xs text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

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
                    No custom QR uploaded. Checkout auto-generates a dynamic QR with exact movie
                    price.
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
                    onChange={(e) => void handleQrFileChange(e)}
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

      {/* Prominent Floating "+" Button to Add a New Movie */}
      <button
        type="button"
        onClick={handleOpenNewMovieModal}
        aria-label="Add new movie"
        title="Add New Movie"
        className="fixed bottom-6 right-5 sm:right-8 z-40 w-14 h-14 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-2xl shadow-blue-950/80 border border-blue-400/35 flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="w-7 h-7" />
      </button>

      {/* Add / Edit / Re-upload Movie Modal */}
      {movieModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/84 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Edit or re-upload movie' : 'Upload new movie'}
        >
          <form
            onSubmit={handleSaveClip}
            className="relative w-full max-w-2xl rounded-2xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/80 overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-white/[0.08] shrink-0">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  {editingId ? 'Edit / Re-upload Movie' : 'Upload New Movie'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tag as Hindi or Kannada, upload thumbnail, 15s preview, and full HD file (≤ 1 GB).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMovieModalOpen(false);
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="Close movie form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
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
                  placeholder="Monsoon Drift"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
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
                  className="w-full px-3.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-language">
                    Language Category *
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
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="Hindi">Hindi</option>
                    <option value="Kannada">Kannada</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-genre">
                    Genre
                  </label>
                  <input
                    id="modal-clip-genre"
                    type="text"
                    required
                    maxLength={40}
                    value={form.genre}
                    onChange={(e) => setForm((f) => ({ ...f, genre: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  />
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
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-price">
                    Price (₹) *
                  </label>
                  <input
                    id="modal-clip-price"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-ratio">
                    Aspect Ratio
                  </label>
                  <select
                    id="modal-clip-ratio"
                    value={form.aspectRatio}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        aspectRatio: e.target.value === '9:16' ? '9:16' : '16:9',
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Vertical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-year">
                    Year
                  </label>
                  <input
                    id="modal-clip-year"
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
              </div>

              {/* Thumbnail Image Upload / URL */}
              <div className="rounded-lg bg-[#07080B] border border-white/[0.06] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-200" htmlFor="modal-clip-thumb">
                    Thumbnail Image (Upload or URL) *
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer">
                    {thumbBusy ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    Upload Thumbnail
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleThumbnailUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3">
                  {form.thumbnailUrl && (
                    <img
                      src={form.thumbnailUrl}
                      alt="Thumbnail preview"
                      className="w-10 h-14 rounded object-cover border border-white/10 shrink-0"
                    />
                  )}
                  <input
                    id="modal-clip-thumb"
                    type="text"
                    required
                    value={form.thumbnailUrl.startsWith('data:') ? '' : form.thumbnailUrl}
                    onChange={(e) => setForm((f) => ({ ...f, thumbnailUrl: e.target.value }))}
                    placeholder={
                      form.thumbnailUrl.startsWith('data:')
                        ? 'Uploaded image attached (ready)'
                        : 'https://... or /src/assets/images/...'
                    }
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0F1117] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {/* 15-Second Preview Clip Upload / Link */}
              <div className="rounded-lg bg-[#07080B] border border-white/[0.06] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-200" htmlFor="modal-clip-trailer">
                    15-Second Preview Clip (Upload or Link) *
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    Upload Video
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => handleVideoUpload(e, 'preview')}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  id="modal-clip-trailer"
                  type="text"
                  required
                  maxLength={500}
                  value={form.trailerUrl}
                  onChange={(e) => setForm((f) => ({ ...f, trailerUrl: e.target.value }))}
                  placeholder="https://example.com/preview-15s.mp4"
                  className="w-full px-3 py-2 rounded-lg bg-[#0F1117] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                />
                {previewUpload && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all"
                        style={{ width: `${previewUpload.pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                      Uploading preview: {previewUpload.label}
                    </p>
                  </div>
                )}
              </div>

              {/* Full Movie File Upload (Up to 1 GB) / Direct Link */}
              <div className="rounded-lg bg-[#07080B] border border-white/[0.06] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-200" htmlFor="modal-clip-full">
                    Full Movie File — 720p/1080p HD (Up to 1 GB or Link) *
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    Upload (≤ 1 GB)
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => handleVideoUpload(e, 'full')}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  id="modal-clip-full"
                  type="text"
                  required
                  maxLength={500}
                  value={form.fullVideoUrl}
                  onChange={(e) => setForm((f) => ({ ...f, fullVideoUrl: e.target.value }))}
                  placeholder="https://example.com/full-movie-1080p.mp4"
                  className="w-full px-3 py-2 rounded-lg bg-[#0F1117] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#2563EB]"
                />
                {movieUpload && (
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${movieUpload.pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-mono text-emerald-300 tabular-nums">
                      Uploading full movie: {movieUpload.label}
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-res">
                    Quality
                  </label>
                  <select
                    id="modal-clip-res"
                    value={form.resolution}
                    onChange={(e) => setForm((f) => ({ ...f, resolution: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#07080B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="1080p Full HD">1080p Full HD</option>
                    <option value="720p HD">720p HD</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="modal-clip-size">
                    File Size
                  </label>
                  <input
                    id="modal-clip-size"
                    type="text"
                    maxLength={32}
                    value={form.fileSize}
                    onChange={(e) => setForm((f) => ({ ...f, fileSize: e.target.value }))}
                    placeholder="850 MB"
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
                Feature this movie in the hero spotlight
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#0B0D12] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMovieModalOpen(false);
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-sm font-medium text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMovie || Boolean(previewUpload) || Boolean(movieUpload)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {savingMovie ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingId ? 'Save Changes' : 'Publish Movie'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
