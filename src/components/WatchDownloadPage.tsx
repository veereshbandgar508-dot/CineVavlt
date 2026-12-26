import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Play,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import {
  formatCurrencyINR,
  formatTimestamp,
  isExternalHostingLink,
  openExternalLink,
  parseYouTubeEmbedUrl,
} from '../lib/validation';
import { Movie, MovieStream, PaymentRequest, PREVIEW_LIMIT_SECONDS } from '../types';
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
  const ratio = movie.aspectRatio || '16:9';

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
          setStreamError('Full movie stream source has not been uploaded yet.');
        }
      } catch (err) {
        if (!active) return;
        setStreamError(
          err instanceof Error ? err.message : 'Unable to load the protected 720p HD stream.',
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

  const isExternalLink = Boolean(stream?.fullVideoUrl && isExternalHostingLink(stream.fullVideoUrl));

  async function handleDownloadMovie() {
    const targetUrl = (stream?.downloadUrl || stream?.fullVideoUrl || '').trim();
    if (!targetUrl) return;
    setDownloading(true);
    setDownloadNote('');
    const filename = `${movie.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-hd.mp4`;

    if (isExternalHostingLink(targetUrl) || parseYouTubeEmbedUrl(targetUrl)) {
      openExternalLink(targetUrl);
      setDownloadNote('Opened your private HD watch & download link.');
      setDownloading(false);
      return;
    }

    try {
      const response = await fetch(targetUrl);
      if (!response.ok) throw new Error('Direct fetch blocked');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setDownloadNote('Download started — check your Downloads folder.');
    } catch {
      openExternalLink(targetUrl);
      setDownloadNote('Download link opened directly in browser.');
    } finally {
      setDownloading(false);
    }
  }

  const isPending = !canAccessFull && latestRequest?.status === 'pending';
  const isRejected = !canAccessFull && latestRequest?.status === 'rejected';

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors mb-5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Catalog
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-7 items-start">
        <div className="lg:col-span-2 space-y-6">
          {/* Player Area */}
          {canAccessFull ? (
            loadingStream ? (
              <div className="aspect-video w-full rounded-xl bg-[#0F1117] border border-white/10 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin" />
                <p className="text-sm text-slate-400">Unlocking your private movie link...</p>
              </div>
            ) : stream ? (
              isExternalLink ? (
                <div className="relative overflow-hidden rounded-2xl bg-[#0B0D12] border border-emerald-500/30 aspect-video flex flex-col items-center justify-center p-6 sm:p-10 text-center">
                  <img
                    src={movie.backdropUrl || movie.thumbnailUrl}
                    alt={movie.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-25"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/75 to-[#07080B]/60" />
                  <div className="relative z-10 max-w-md space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
                      <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                      Full Movie Unlocked!
                    </h2>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      Your private high-quality movie link is ready. Tap below to stream the full
                      movie and download it to your phone.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleDownloadMovie()}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors shadow-lg shadow-emerald-950/60 cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Watch Full Movie &amp; Download
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-[#0B0D12] rounded-2xl p-3 sm:p-4 border border-white/[0.06]">
                  <VideoPlayer
                    src={stream.fullVideoUrl}
                    poster={movie.backdropUrl || movie.thumbnailUrl}
                    title={`${movie.title} — ${stream.resolution || '720p / 1080p HD'}`}
                    aspectRatio={ratio}
                  />
                </div>
              )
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
                As soon as the admin clicks Accept, this movie unlocks automatically and you will
                receive a notification saying &ldquo;Your movie is ready to watch!&rdquo;.
              </p>
              {latestRequest && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-400 border-t border-white/[0.08] pt-4 tabular-nums">
                  <span>
                    Ref: <strong className="font-mono text-slate-200">{latestRequest.utrNumber}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Amount: <strong className="text-slate-200">{formatCurrencyINR(latestRequest.amount)}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimestamp(latestRequest.createdAt)}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => onWatchTrailer(movie)}
                className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Watch 15s Preview
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Show exact 15-second preview inline in selected ratio */}
              <div className="bg-[#0B0D12] rounded-2xl p-3 sm:p-4 border border-white/[0.06]">
                <VideoPlayer
                  src={movie.trailerUrl}
                  poster={movie.backdropUrl || movie.thumbnailUrl}
                  title={`${movie.title} — 15s Preview`}
                  aspectRatio={ratio}
                  previewLimitSeconds={PREVIEW_LIMIT_SECONDS}
                  price={movie.price}
                  onBuyNow={() => onBuy(movie)}
                />
              </div>

              {isRejected && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-4 py-3 text-xs text-rose-200">
                  {latestRequest?.rejectionReason ||
                    'Your previous payment request could not be verified. Please submit a valid UTR / Transaction ID.'}
                </div>
              )}

              <button
                type="button"
                onClick={() => onBuy(movie)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer tabular-nums"
              >
                <Lock className="w-4 h-4" />
                Buy Now - {formatCurrencyINR(movie.price)}
              </button>
            </div>
          )}

          {/* Details */}
          <div className="pt-1">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
              {movie.title}
            </h1>
            <p className="text-sm text-slate-400 mt-2 tabular-nums">
              {movie.language ? `${movie.language} · ` : ''}
              {movie.genre} · {movie.releaseYear} · {movie.duration} · Ratio: {ratio} · Sold:{' '}
              {movie.soldCount ?? 0}
            </p>
            <p className="text-base text-slate-300 leading-relaxed mt-4 max-w-[68ch]">
              {movie.synopsis}
            </p>
          </div>
        </div>

        {/* Right Column: Access Status & Download Controls */}
        <aside className="rounded-xl bg-[#0F1117] border border-white/10 p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">Access & Download</h3>
            <div className="mt-3 flex items-center gap-2 text-sm">
              {canAccessFull ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300 font-medium">
                    {isAdmin && !unlocked
                      ? 'Admin Preview Access'
                      : `Unlocked · ${stream?.resolution || '720p / 1080p HD'} Ready`}
                  </span>
                </>
              ) : isPending ? (
                <>
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-amber-200 font-medium">Verification Pending</span>
                </>
              ) : isRejected ? (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="text-rose-300 font-medium">Payment Rejected</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-slate-300 font-medium">15s Preview Only</span>
                </>
              )}
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Duration</span>
              <span className="text-slate-100 tabular-nums">{movie.duration}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Aspect Ratio</span>
              <span className="text-slate-100 tabular-nums">{ratio}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Quality</span>
              <span className="text-slate-100">{stream?.resolution || '720p / 1080p HD'}</span>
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
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Sold</span>
              <span className="text-slate-100 tabular-nums">{movie.soldCount ?? 0}</span>
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-5 space-y-3">
            <button
              type="button"
              onClick={handleDownloadMovie}
              disabled={!canAccessFull || !(stream?.downloadUrl || stream?.fullVideoUrl) || downloading}
              className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-white text-sm font-semibold transition-colors disabled:bg-white/[0.06] disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer ${
                isExternalLink
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isExternalLink ? (
                <ExternalLink className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {downloading
                ? 'Opening Link...'
                : isExternalLink
                  ? 'Watch Full Movie & Download'
                  : 'Download Movie'}
            </button>

            {downloadNote && (
              <p className="text-xs text-emerald-300 text-center">{downloadNote}</p>
            )}

            {!canAccessFull && !isPending && (
              <button
                type="button"
                onClick={() => onBuy(movie)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#2563EB]/50 hover:bg-[#2563EB]/15 text-blue-300 text-sm font-medium transition-colors cursor-pointer tabular-nums"
              >
                {isRejected
                  ? 'Resubmit Payment Proof'
                  : `Buy Now - ${formatCurrencyINR(movie.price)}`}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
