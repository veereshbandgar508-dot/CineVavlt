import { useEffect } from 'react';
import { Lock, Play, X } from 'lucide-react';
import { formatCurrencyINR } from '../lib/validation';
import { Movie, PREVIEW_LIMIT_SECONDS } from '../types';
import { VideoPlayer } from './VideoPlayer';

interface TrailerModalProps {
  movie: Movie | null;
  unlocked: boolean;
  hasPending: boolean;
  onClose: () => void;
  onBuy: (movie: Movie) => void;
  onOpenWatch: (movie: Movie) => void;
}

export function TrailerModal({
  movie,
  unlocked,
  hasPending,
  onClose,
  onBuy,
  onOpenWatch,
}: TrailerModalProps) {
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (movie) {
      document.addEventListener('keydown', handleKey);
    }
    return () => document.removeEventListener('keydown', handleKey);
  }, [movie, onClose]);

  if (!movie) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/88 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`${movie.title} 15-second preview`}
    >
      <div className="relative w-full max-w-4xl rounded-2xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/80 overflow-hidden my-auto">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-white truncate">
              {movie.title} — 15s Preview
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {movie.language ? `${movie.language} · ` : ''}
              {movie.genre} · {movie.duration} · {movie.aspectRatio || '16:9'} · Sold:{' '}
              {movie.soldCount ?? 0}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 bg-[#07080B]">
          <VideoPlayer
            src={movie.trailerUrl}
            poster={movie.backdropUrl || movie.thumbnailUrl}
            title={`${movie.title} 15-Second Preview`}
            aspectRatio={movie.aspectRatio || '16:9'}
            previewLimitSeconds={unlocked ? undefined : PREVIEW_LIMIT_SECONDS}
            price={movie.price}
            onBuyNow={() => {
              onClose();
              onBuy(movie);
            }}
            autoPlay
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 border-t border-white/[0.08] bg-[#0F1117]">
          <p className="text-sm text-slate-300 max-w-xl">{movie.synopsis}</p>
          <div className="flex items-center gap-3 shrink-0">
            {unlocked ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWatch(movie);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Watch HD (720p/1080p)
              </button>
            ) : hasPending ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWatch(movie);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Verification Pending
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBuy(movie);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                <Lock className="w-4 h-4" />
                Buy Now - {formatCurrencyINR(movie.price)}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
