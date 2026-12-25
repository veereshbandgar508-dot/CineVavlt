import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { buildAppDeepLinks, formatCurrencyINR, isValidUtr } from '../lib/validation';
import { Movie, PaymentSettings, SCHEMA_LIMITS } from '../types';

interface PaymentModalProps {
  movie: Movie | null;
  paymentSettings: PaymentSettings;
  onClose: () => void;
  onSubmitted: (movie: Movie) => void;
}

export function PaymentModal({ movie, paymentSettings, onClose, onSubmitted }: PaymentModalProps) {
  const { user, emailVerified, resendVerificationEmail, refreshUser } = useAuth();
  const [payerUpiId, setPayerUpiId] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [qrImgFailed, setQrImgFailed] = useState(false);

  useEffect(() => {
    setQrImgFailed(false);
  }, [paymentSettings.qrCodeUrl]);

  const deepLinks = useMemo(() => {
    if (!movie) return null;
    return buildAppDeepLinks({
      upiId: paymentSettings.upiId,
      payeeName: paymentSettings.payeeName,
      amount: movie.price,
      note: `CineVault ${movie.title}`,
    });
  }, [movie, paymentSettings.upiId, paymentSettings.payeeName]);

  if (!movie || !user || !deepLinks) return null;

  async function handleCopyUpi() {
    try {
      await navigator.clipboard.writeText(paymentSettings.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Please copy the UPI ID manually.');
    }
  }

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
      setError('Please verify your email address first before submitting a payment request.');
      return;
    }

    const cleanedRef = utrInput.trim();
    if (!isValidUtr(cleanedRef)) {
      setError(
        'Enter a valid UTR / Transaction ID (at least 6 letters, digits, or UPI reference characters).',
      );
      return;
    }

    setSubmitting(true);
    try {
      const safeName = (user.displayName || user.email.split('@')[0] || 'Viewer')
        .trim()
        .slice(0, SCHEMA_LIMITS.displayName.max);

      const payload: Record<string, unknown> = {
        userId: user.uid,
        userEmail: user.email,
        userName: safeName,
        movieId: movie.id,
        movieTitle: movie.title.slice(0, SCHEMA_LIMITS.title.max),
        amount: movie.price,
        utrNumber: cleanedRef.slice(0, SCHEMA_LIMITS.utr.max),
        upiId: paymentSettings.upiId.slice(0, SCHEMA_LIMITS.upiId.max),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const cleanPayerUpi = payerUpiId.trim();
      if (cleanPayerUpi) {
        payload.payerUpiId = cleanPayerUpi.slice(0, SCHEMA_LIMITS.payerUpiId.max);
      }

      await addDoc(collection(db, 'paymentRequests'), payload);

      setUtrInput('');
      setPayerUpiId('');
      onSubmitted(movie);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'paymentRequests');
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
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-xl font-bold text-white tracking-tight tabular-nums">
              Pay {formatCurrencyINR(movie.price)} via UPI
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {movie.title} · 720p HD streaming & device download
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
            aria-label="Close payment modal"
          >
            <X className="w-5 h-5" />
          </button>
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
              Pre-filled amount for FamPay, PhonePe, GPay & Paytm
            </p>

            {/* Copyable UPI ID */}
            <div className="w-full mt-3.5 flex items-center gap-2">
              <code className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0F1117] border border-white/10 text-xs font-mono text-slate-100 truncate text-left">
                {paymentSettings.upiId}
              </code>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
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

          {/* Right: Payer UPI ID & UTR submission form */}
          <form onSubmit={handleSubmit} className="flex flex-col justify-between">
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-white">Confirm Payment</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  After paying {formatCurrencyINR(movie.price)}, enter your UPI ID and UTR /
                  Transaction ID so the admin can verify and unlock your movie.
                </p>
              </div>

              {!emailVerified && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-amber-200">
                    <MailCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                    <span>
                      Verify your email address ({user.email}) before submitting a payment request.
                    </span>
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

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="payer-upi">
                  Your UPI ID (e.g., name@fam / name@ybl)
                </label>
                <input
                  id="payer-upi"
                  type="text"
                  value={payerUpiId}
                  onChange={(e) => setPayerUpiId(e.target.value)}
                  placeholder="yourname@ybl"
                  maxLength={100}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/15 font-mono text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="utr-number">
                  UTR / Transaction Reference ID *
                </label>
                <input
                  id="utr-number"
                  type="text"
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.replace(/\s/g, '').slice(0, 64))}
                  placeholder="435218907612"
                  maxLength={64}
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080B] border border-white/15 font-mono text-sm tracking-wider tabular-nums text-white placeholder:text-slate-600 focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="rounded-lg bg-[#07080B] border border-white/[0.06] px-3.5 py-2.5 text-xs text-slate-400 space-y-1">
                <p>Buyer: <span className="text-slate-200">{user.email}</span></p>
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
                  utrInput.trim().length < SCHEMA_LIMITS.utr.min ||
                  !emailVerified ||
                  Boolean(movie.isPreviewOnly)
                }
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Submit Payment Request
              </button>
              <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                <span>Unlocks instantly once admin accepts</span>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
