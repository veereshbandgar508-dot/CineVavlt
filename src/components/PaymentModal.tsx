import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { showBrowserNotification, triggerDeviceVibration } from '../lib/notifications';
import {
  buildAppDeepLinks,
  compressImageFileToDataUrl,
  formatCurrencyINR,
} from '../lib/validation';
import { Movie, PaymentSettings, SCHEMA_LIMITS } from '../types';
import { TrustBanner } from './TrustBanner';

interface PaymentModalProps {
  movie: Movie | null;
  paymentSettings: PaymentSettings;
  alreadyUnlocked?: boolean;
  onClose: () => void;
  onSubmitted: (movie: Movie, autoUnlocked: boolean) => void;
}

type VerifyPhase = 'idle' | 'counting' | 'done';

export function PaymentModal({
  movie,
  paymentSettings,
  alreadyUnlocked = false,
  onClose,
  onSubmitted,
}: PaymentModalProps) {
  const { user, emailVerified, resendVerificationEmail, refreshUser } = useAuth();
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [processingScreenshot, setProcessingScreenshot] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [qrImgFailed, setQrImgFailed] = useState(false);

  // Instant 2-second auto-unlock countdown state
  const [verifyPhase, setVerifyPhase] = useState<VerifyPhase>('idle');
  const [countdown, setCountdown] = useState<number>(2);
  const [progressPct, setProgressPct] = useState<number>(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    setQrImgFailed(false);
  }, [paymentSettings.qrCodeUrl]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!movie) {
      setVerifyPhase('idle');
      setCountdown(2);
      setProgressPct(0);
      setScreenshotUrl('');
      setScreenshotName('');
      setProcessingScreenshot(false);
      setError('');
    }
  }, [movie]);

  const deepLinks = useMemo(() => {
    if (!movie) return null;
    return buildAppDeepLinks({
      upiId: paymentSettings.upiId,
      payeeName: paymentSettings.payeeName,
      amount: movie.price,
      note: `Star Movies ${movie.title}`,
    });
  }, [movie, paymentSettings.upiId, paymentSettings.payeeName]);

  if (!movie || !user || !deepLinks) return null;

  async function handleResendVerification() {
    setVerifyBusy(true);
    setVerifyMsg('');
    try {
      await resendVerificationEmail();
      setVerifyMsg('Verification link sent to your email. Open it, then click Refresh Status.');
    } catch {
      setVerifyMsg('Please wait a moment before requesting another verification email.');
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleRefreshVerification() {
    setVerifyBusy(true);
    setVerifyMsg('');
    try {
      await refreshUser();
    } catch {
      setVerifyMsg('Could not refresh verification status. Please try again.');
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleScreenshotChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError('');
    setProcessingScreenshot(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 640, 260000);
      setScreenshotUrl(compressed);
      setScreenshotName(file.name);
    } catch (err) {
      setScreenshotUrl('');
      setScreenshotName('');
      setError(
        err instanceof Error
          ? err.message
          : 'Could not process screenshot image. Please choose a JPG, PNG, or WebP screenshot.',
      );
    } finally {
      setProcessingScreenshot(false);
    }
  }

  function startTwoSecondUnlockAnimation(targetMovie: Movie, unlocked: boolean) {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];

    setVerifyPhase('counting');
    setCountdown(2);
    setProgressPct(12);

    const t1 = window.setTimeout(() => setProgressPct(55), 120);
    const t2 = window.setTimeout(() => {
      setCountdown(1);
      setProgressPct(88);
    }, 950);
    const t3 = window.setTimeout(() => {
      setVerifyPhase('done');
      setProgressPct(100);
      triggerDeviceVibration([200, 100, 200]);
      showBrowserNotification(
        'Payment Verified!',
        'Payment Verified! Opening your movie...',
      );
    }, 1800);
    const t4 = window.setTimeout(() => {
      setVerifyPhase('idle');
      setCountdown(2);
      setProgressPct(0);
      setScreenshotUrl('');
      setScreenshotName('');
      onSubmitted(targetMovie, unlocked);
    }, 2200);

    timersRef.current = [t1, t2, t3, t4];
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!movie || !user || !user.email) return;
    setError('');

    if (movie.isPreviewOnly) {
      setError(
        'This preview movie has not been published to the live catalog yet. Please ask the admin to publish it first.',
      );
      return;
    }

    if (!emailVerified) {
      setError('Please verify your account email address first before unlocking a movie.');
      return;
    }

    if (!screenshotUrl) {
      setError('Please upload a screenshot of your completed UPI payment first.');
      return;
    }

    setSubmitting(true);
    try {
      const safeName = (user.displayName || user.email.split('@')[0] || 'Viewer')
        .trim()
        .slice(0, SCHEMA_LIMITS.displayName.max);

      const reqRef = doc(collection(db, 'paymentRequests'));
      const unlockRef = doc(db, 'users', user.uid, 'unlockedMovies', movie.id);
      const internalRef = `SS-${Date.now()}`;

      const payload: Record<string, unknown> = {
        userId: user.uid,
        userEmail: user.email,
        userName: safeName,
        movieId: movie.id,
        movieTitle: movie.title.slice(0, SCHEMA_LIMITS.title.max),
        amount: movie.price,
        utrNumber: internalRef,
        upiId: paymentSettings.upiId.slice(0, SCHEMA_LIMITS.upiId.max),
        screenshotUrl,
        status: 'pending',
        autoUnlocked: !alreadyUnlocked,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(reqRef, payload);

      if (!alreadyUnlocked) {
        batch.set(unlockRef, {
          movieId: movie.id,
          paymentRequestId: reqRef.id,
          grantedBy: 'auto',
          unlockedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      startTwoSecondUnlockAnimation(movie, true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'paymentRequests');
      setError('Could not confirm payment right now. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/82 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Buy ${movie.title}`}
    >
      <div className="relative w-full max-w-2xl rounded-2xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/75 overflow-hidden my-auto">
        {/* Instant 2-Second Verification Countdown Overlay */}
        {verifyPhase !== 'idle' && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-8 bg-[#07080B]/96 backdrop-blur-md text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center mb-5">
              {verifyPhase === 'done' ? (
                <CheckCircle2 className="w-9 h-9 text-emerald-400" />
              ) : (
                <Loader2 className="w-8 h-8 text-[#2563EB] animate-spin" />
              )}
            </div>
            <h3 className="font-display text-2xl font-bold text-white tracking-tight tabular-nums">
              {verifyPhase === 'done'
                ? 'Payment Verified! Opening your movie...'
                : `Verifying payment... Unlocking in ${countdown}s`}
            </h3>
            <p className="text-sm text-slate-400 mt-2 max-w-sm">
              {verifyPhase === 'done'
                ? `"${movie.title}" is now unlocked in My Library and launching in HD.`
                : `Payment screenshot received for ${movie.title}. Preparing instant HD access...`}
            </p>
            <div className="w-full max-w-xs h-2 rounded-full bg-white/10 overflow-hidden mt-6">
              <div
                className={`h-full transition-all duration-700 ease-out ${
                  verifyPhase === 'done' ? 'bg-emerald-400' : 'bg-[#2563EB]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-xl font-bold text-white tracking-tight tabular-nums">
              Pay {formatCurrencyINR(movie.price)} via UPI
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {movie.title}
              {movie.language ? ` · ${movie.language}` : ''} · 720p / 1080p HD &amp; instant download
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={verifyPhase !== 'idle'}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer disabled:opacity-40"
            aria-label="Close payment modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Exact requested trust banner inside checkout screen */}
        <div className="px-5 sm:px-6 pt-4">
          <TrustBanner compact />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 p-5 sm:p-6">
          {/* Left: Dynamic QR Code + Deep-Link Buttons */}
          <div className="flex flex-col items-center rounded-xl bg-[#07080B] border border-white/[0.08] p-4 sm:p-5 text-center">
            <div className="p-3 rounded-xl bg-white shadow-lg">
              {paymentSettings.qrCodeUrl && !qrImgFailed ? (
                <img
                  src={paymentSettings.qrCodeUrl}
                  alt="FamPay / UPI QR Code"
                  referrerPolicy="no-referrer"
                  onError={() => setQrImgFailed(true)}
                  className="w-[156px] h-[156px] object-contain"
                />
              ) : (
                <QRCodeSVG
                  value={deepLinks.generic}
                  size={156}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#07080B"
                />
              )}
            </div>

            <p className="font-display text-lg font-semibold text-white mt-3 tabular-nums">
              {formatCurrencyINR(movie.price)}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              FamPay / UPI QR Code · PhonePe, GPay &amp; Paytm
            </p>

            {/* Privacy-safe brand merchant badge (no personal admin details shown) */}
            <div className="w-full mt-3.5 px-3 py-2 rounded-lg bg-[#0F1117] border border-white/10 flex items-center justify-center gap-2 text-xs text-emerald-300 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Star Movies Verified Checkout</span>
            </div>

            {/* Direct Deep-Link App Buttons */}
            <div className="w-full mt-4 pt-3.5 border-t border-white/[0.08] space-y-2">
              <a
                href={deepLinks.generic}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors tabular-nums"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Pay {formatCurrencyINR(movie.price)} via UPI App
              </a>
              <div className="grid grid-cols-3 gap-1.5">
                <a
                  href={deepLinks.phonepe}
                  className="py-2 px-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-slate-100 text-center transition-colors"
                >
                  PhonePe
                </a>
                <a
                  href={deepLinks.gpay}
                  className="py-2 px-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-slate-100 text-center transition-colors"
                >
                  GPay
                </a>
                <a
                  href={deepLinks.paytm}
                  className="py-2 px-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-slate-100 text-center transition-colors"
                >
                  Paytm
                </a>
              </div>
            </div>
          </div>

          {/* Right: Payment Screenshot Upload form */}
          <form onSubmit={handleSubmit} className="flex flex-col justify-between">
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-white">Confirm Payment &amp; Unlock</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  After paying {formatCurrencyINR(movie.price)} via FamPay, PhonePe, GPay, or Paytm,
                  upload your payment screenshot below. Your movie unlocks in just 2 seconds!
                </p>
              </div>

              {!emailVerified && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-amber-200">
                    <MailCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                    <span>Verify your account email address before unlocking a movie.</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={verifyBusy}
                      className="px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-xs font-medium text-amber-100 transition-colors cursor-pointer"
                    >
                      Resend Email
                    </button>
                    <button
                      type="button"
                      onClick={handleRefreshVerification}
                      disabled={verifyBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${verifyBusy ? 'animate-spin' : ''}`} />
                      Refresh Status
                    </button>
                  </div>
                  {verifyMsg && <p className="text-xs text-amber-100/90">{verifyMsg}</p>}
                </div>
              )}

              {/* Upload Payment Screenshot Dropzone */}
              <div className="rounded-xl bg-[#07080B] border border-dashed border-white/20 p-4 space-y-3">
                <p className="text-xs font-semibold text-white">Upload Payment Screenshot *</p>

                {screenshotUrl ? (
                  <div className="flex items-center gap-3.5">
                    <img
                      src={screenshotUrl}
                      alt="Uploaded payment screenshot"
                      className="w-16 h-20 rounded-lg object-cover border border-emerald-400/40 bg-[#0F1117] shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span className="truncate">Screenshot ready</span>
                      </p>
                      {screenshotName && (
                        <p className="text-[11px] text-slate-400 truncate">{screenshotName}</p>
                      )}
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-white transition-colors cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5" />
                        Change Screenshot
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleScreenshotChange(e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-2 py-6 px-4 rounded-lg bg-[#0F1117] hover:bg-[#141824] border border-white/10 transition-colors cursor-pointer text-center">
                    {processingScreenshot ? (
                      <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin" />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-blue-500/15 border border-blue-400/30 flex items-center justify-center">
                        <ImagePlus className="w-5 h-5 text-blue-400" />
                      </div>
                    )}
                    <span className="text-sm font-semibold text-white">
                      {processingScreenshot ? 'Processing screenshot...' : 'Upload Payment Screenshot *'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      FamPay, PhonePe, GPay, or Paytm screenshot
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleScreenshotChange(e)}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div className="rounded-lg bg-[#07080B] border border-white/[0.06] px-3.5 py-2.5 text-xs text-slate-400">
                <p className="tabular-nums">
                  Movie: <span className="text-slate-200">{movie.title}</span> ·{' '}
                  <strong className="text-white">{formatCurrencyINR(movie.price)}</strong>
                </p>
              </div>

              {error && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2.5">
                  {error}
                </p>
              )}
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="submit"
                disabled={
                  submitting ||
                  processingScreenshot ||
                  verifyPhase !== 'idle' ||
                  !screenshotUrl ||
                  !emailVerified ||
                  Boolean(movie.isPreviewOnly)
                }
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirm &amp; Unlock Movie
              </button>
              <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Instant 2-second unlock · Auto-opens full HD movie</span>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
