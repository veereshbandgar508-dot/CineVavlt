import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Lock,
  Play,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import { formatCurrencyINR, formatTimestamp, parseYouTubeEmbedUrl } from '../lib/validation';
import { Movie, MovieStream, PaymentRequest } from '../types';
import { VideoPlayer } from './VideoPlayer';

interface WatchDownloadPageProps {
  movie: Movie;
  unlocked: boolean;
  latestRequest: PaymentRequest | null;
  onBack: () => void;
  onBuy: (movie: Movie) => void;
  onWatchTrailer: (movie: Movie) => void;
}

export function WatchDownloadPage({
  movie,
  unlocked,
  latestRequest,
  onBack,
  onBuy,
  onWatchTrailer,
}: WatchDownloadPageProps) {
  const { isAdmin } = useAuth();
  const [stream, setStream] = useState<MovieStream | null>(null);
  const [loadingStream, setLoadingStream] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadNote, setDownloadNote] = useState('');

  const canAccessFull = unlocked || isAdmin;

  useEffect(() => {
    let active = true;
    async function loadProtectedStream() {
      if (!canAccessFull || movie.isPreviewOnly) {
        setStream(null);
        return;
      }
      setLoadingStream(true);
      setStreamError('');
      try {
        const snap = await getDoc(doc(db, 'movieStreams', movie.id));
        if (!active) return;
        if (snap.exists()) {
          setStream(snap.data() as MovieStream);
        } else {
          setStreamError('Full HD stream source has not been uploaded for this clip yet.');
        }
      } catch (err) {
        if (!active) return;
        setStreamError(
          err instanceof Error ? err.message : 'Unable to load the protected HD stream right now.',
        );
      } finally {
        if (active) setLoadingStream(false);
      }
    }
    void loadProtectedStream();
    return () => {
      active = false;
    };
  }, [canAccessFull, movie.id, movie.isPreviewOnly]);

  async function handleDownloadHd() {
    if (!stream?.downloadUrl) return;
    setDownloading(true);
    setDownloadNote('');
    const filename = `${movie.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-hd.mp4`;

    const isYouTube = Boolean(parseYouTubeEmbedUrl(stream.downloadUrl));
    if (isYouTube) {
      const a = document.createElement('a');
      a.href = stream.downloadUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloadNote('Opened hosted video source in a new tab.');
      setDownloading(false);
      return;
    }

    try {
      const response = await fetch(stream.downloadUrl);
      if (!response.ok) throw new Error('Direct download fetch blocked');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setDownloadNote('Download started successfully.');
    } catch {
      const a = document.createElement('a');
      a.href = stream.downloadUrl;
      a.download = filename;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloadNote('Opened direct HD download link in a new tab.');
    } finally {
      setDownloading(false);
    }
  }

  const isPending = !canAccessFull && latestRequest?.status === 'pending';
  const isRejected = !canAccessFull && latestRequest?.status === 'rejected';

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Catalog
      </button>

      {/* Main layout: Player + Side Info */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-6">
          {/* Player Area */}
          {canAccessFull ? (
            loadingStream ? (
              <div className="aspect-video w-full rounded-xl bg-[#0F1117] border border-white/10 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin" />
                <p className="text-sm text-slate-400">Loading Full HD stream...</p>
              </div>
            ) : stream ? (
              <VideoPlayer
                src={stream.fullVideoUrl}
                poster={movie.backdropUrl || movie.thumbnailUrl}
                title={`${movie.title} — Full HD`}
              />
            ) : (
              <div className="aspect-video w-full rounded-xl bg-[#0F1117] border border-white/10 flex flex-col items-center justify-center p-6 text-center">
                <AlertCircle className="w-7 h-7 text-amber-400 mb-3" />
                <p className="text-sm text-slate-200">{streamError || 'Stream unavailable.'}</p>
              </div>
            )
          ) : isPending ? (
            <div className="aspect-video w-full rounded-xl bg-[#0F1117] border border-amber-500/25 flex flex-col items-center justify-center p-6 sm:p-10 text-center">
              <div className="w-12 h-12 rounded-full bg-amber-500/15 flex items-center justify-center mb-4">
                <Clock className="w-6 h-6 text-amber-300" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white">
                Payment Verification Pending
              </h2>
              <p className="text-sm text-slate-300 mt-2 max-w-md leading-relaxed">
                Your payment request is being verified by our admin team. As soon as it is approved,
                the Full HD player and download button will unlock automatically on this screen.
              </p>
              {latestRequest && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-400 border-t border-white/[0.08] pt-4 tabular-nums">
                  <span>
                    UTR: <strong className="font-mono text-slate-200">{latestRequest.utrNumber}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Amount: <strong className="text-slate-200">{formatCurrencyINR(latestRequest.amount)}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Submitted {formatTimestamp(latestRequest.createdAt)}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => onWatchTrailer(movie)}
                className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Watch Free Trailer While Waiting
              </button>
            </div>
          ) : (
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#0F1117] border border-white/10">
              <img
                src={movie.backdropUrl || movie.thumbnailUrl}
                alt={movie.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-45"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/70 to-[#07080B]/40 flex flex-col items-center justify-center p-6 text-center">
                <Lock className="w-8 h-8 text-slate-200 mb-4" />
                <h2 className="font-display text-2xl font-bold text-white">
                  Unlock Full HD Video & Download
                </h2>
                <p className="text-sm text-slate-300 mt-2 max-w-md">
                  {isRejected
                    ? latestRequest?.rejectionReason ||
                      'Your previous payment request could not be verified. Please submit a valid 12-digit UTR to unlock.'
                    : 'Watch the trailer free or complete a one-time UPI payment to stream in 1080p Full HD and save offline.'}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onWatchTrailer(movie)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Watch Trailer
                  </button>
                  <button
                    type="button"
                    onClick={() => onBuy(movie)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer tabular-nums"
                  >
                    <Lock className="w-4 h-4" />
                    Buy Full Access · {formatCurrencyINR(movie.price)}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Details under player */}
          <div className="pt-2">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
              {movie.title}
            </h1>
            <p className="text-sm text-slate-400 mt-2 tabular-nums">
              {movie.genre} · {movie.releaseYear} · {movie.duration} · {formatCurrencyINR(movie.price)}
            </p>
            <p className="text-base text-slate-300 leading-relaxed mt-5 max-w-[68ch]">
              {movie.synopsis}
            </p>
          </div>
        </div>

        {/* Right Column: Access Status & Download Controls */}
        <aside className="rounded-xl bg-[#0F1117] border border-white/10 p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">Access & Downloads</h3>
            <div className="mt-3 flex items-center gap-2 text-sm">
              {canAccessFull ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300 font-medium">
                    {isAdmin && !unlocked ? 'Admin Preview Access' : 'Full HD Access Unlocked'}
                  </span>
                </>
              ) : isPending ? (
                <>
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-amber-200 font-medium">Payment Verification Pending</span>
                </>
              ) : isRejected ? (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="text-rose-300 font-medium">Payment Rejected</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-slate-300 font-medium">Locked · Free Trailer Available</span>
                </>
              )}
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Runtime</span>
              <span className="text-slate-100 tabular-nums">{movie.duration}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Quality</span>
              <span className="text-slate-100">{stream?.resolution || '1080p Full HD'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">File Size</span>
              <span className="text-slate-100 tabular-nums">{stream?.fileSize || 'HD MP4'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Price</span>
              <span className="text-slate-100 font-semibold tabular-nums">
                {formatCurrencyINR(movie.price)}
              </span>
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-5 space-y-3">
            <button
              type="button"
              onClick={handleDownloadHd}
              disabled={!canAccessFull || !stream?.downloadUrl || downloading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:bg-white/[0.06] disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {downloading ? 'Preparing Download...' : 'Download HD Video'}
            </button>

            {downloadNote && (
              <p className="text-xs text-emerald-300 text-center">{downloadNote}</p>
            )}

            <button
              type="button"
              onClick={() => onWatchTrailer(movie)}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-slate-100 text-sm font-medium transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Watch Trailer Preview
            </button>

            {!canAccessFull && !isPending && (
              <button
                type="button"
                onClick={() => onBuy(movie)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#2563EB]/50 hover:bg-[#2563EB]/15 text-blue-300 text-sm font-medium transition-colors cursor-pointer tabular-nums"
              >
                {isRejected ? 'Resubmit Payment Proof' : `Buy for ${formatCurrencyINR(movie.price)}`}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
