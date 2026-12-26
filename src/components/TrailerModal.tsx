import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Lock, Play, X } from 'lucide-react';
import { formatCurrencyINR } from '../lib/validation';
import { Movie, PREVIEW_LIMIT_SECONDS } from '../types';
import { VideoPlayer, VideoPlayerHandle } from './VideoPlayer';

export interface TrailerModalHandle {
  playWithSound: () => void;
}

interface TrailerModalProps {
  movie: Movie | null;
  unlocked: boolean;
  hasPending: boolean;
  onClose: () => void;
  onBuy: (movie: Movie) => void;
  onOpenWatch: (movie: Movie) => void;
}

export const TrailerModal = forwardRef<TrailerModalHandle, TrailerModalProps>(
  function TrailerModal(
    { movie, unlocked, hasPending, onClose, onBuy, onOpenWatch },
    ref,
  ) {
    const playerRef = useRef<VideoPlayerHandle | null>(null);

    useImperativeHandle(ref, () => ({
      playWithSound() {
        playerRef.current?.playWithSound();
      },
    }));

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
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-sm overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={`${movie.title} 15-second preview`}
      >
        <div className="relative w-full max-w-md rounded-2xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/85 overflow-hidden my-auto max-h-[94vh] flex flex-col">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white truncate">
                {movie.title}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums truncate">
                15s Preview · {movie.language ? `${movie.language} · ` : ''}
                {movie.duration} · Sold: {movie.soldCount ?? 0}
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

          <div className="p-3 sm:p-4 bg-[#07080B] overflow-y-auto flex-1 space-y-4">
            {/* 9:16 Vertical 15-Second Preview Player with Full Sound */}
            <VideoPlayer
              ref={playerRef}
              src={movie.trailerUrl}
              poster={movie.backdropUrl || movie.thumbnailUrl}
              title={`${movie.title} 15-Second Preview`}
              aspectRatio="9:16"
              fillCover
              defaultUnmuted
              showAudioToggle
              previewLimitSeconds={unlocked ? undefined : PREVIEW_LIMIT_SECONDS}
              price={movie.price}
              onBuyNow={() => {
                onClose();
                onBuy(movie);
              }}
              autoPlay
            />

            {/* Title, Description & Prominent Buy Now Button right below player */}
            <div className="space-y-3 px-1">
              <div>
                <h3 className="font-display text-lg font-bold text-white leading-tight">
                  {movie.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                  {movie.synopsis}
                </p>
              </div>

              {unlocked ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWatch(movie);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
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
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-sm font-medium transition-colors cursor-pointer"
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
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer tabular-nums shadow-lg shadow-blue-950/60"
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
  },
);
