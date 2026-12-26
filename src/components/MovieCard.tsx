import { useState } from 'react';
import { CheckCircle2, Clock, Film, Lock, Play } from 'lucide-react';
import { formatCurrencyINR } from '../lib/validation';
import { Movie } from '../types';

interface MovieCardProps {
  movie: Movie;
  unlocked: boolean;
  hasPending: boolean;
  onWatchTrailer: (movie: Movie) => void;
  onBuy: (movie: Movie) => void;
  onOpenWatch: (movie: Movie) => void;
}

export function MovieCard({
  movie,
  unlocked,
  hasPending,
  onWatchTrailer,
  onBuy,
  onOpenWatch,
}: MovieCardProps) {
  const [imgError, setImgError] = useState(false);
  const sold = Number(movie.soldCount ?? 0);

  return (
    <article className="group flex flex-col bg-[#0F1117] rounded-xl overflow-hidden border border-white/[0.08] hover:border-white/20 transition-colors">
      {/* 16:9 Widescreen Banner Thumbnail — tapping opens 9:16 vertical preview player */}
      <button
        type="button"
        onClick={() => onWatchTrailer(movie)}
        className="relative aspect-video w-full overflow-hidden bg-[#141722] text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
        aria-label={`Play 15-second preview of ${movie.title}`}
      >
        {!imgError ? (
          <img
            src={movie.thumbnailUrl}
            alt={movie.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#161B29] via-[#0F1117] to-[#07080B]">
            <Film className="w-7 h-7 text-slate-600 mb-2" />
            <span className="font-display text-sm font-semibold text-slate-300">
              {movie.title}
            </span>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0F1117] via-[#0F1117]/65 to-transparent pointer-events-none" />

        {/* Subtle centered play indicator on hover/tap */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full bg-black/55 border border-white/25 backdrop-blur-sm flex items-center justify-center text-white opacity-90 group-hover:scale-110 transition-transform">
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </div>
        </div>

        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-mono tabular-nums text-slate-100/95 drop-shadow">
          <span>Sold: {sold}</span>
          <span>{movie.duration}</span>
        </div>

        {unlocked && (
          <div className="absolute inset-x-0 top-0 p-2.5 bg-gradient-to-b from-black/75 to-transparent flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Unlocked</span>
          </div>
        )}
        {!unlocked && hasPending && (
          <div className="absolute inset-x-0 top-0 p-2.5 bg-gradient-to-b from-black/75 to-transparent flex items-center gap-1.5 text-xs font-medium text-amber-300">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Pending Review</span>
          </div>
        )}
      </button>

      {/* Content */}
      <div className="flex flex-col flex-1 p-4">
        <button
          type="button"
          onClick={() => onWatchTrailer(movie)}
          className="text-left cursor-pointer focus:outline-none"
        >
          <h3 className="font-display text-base font-semibold text-white group-hover:text-blue-300 transition-colors truncate">
            {movie.title}
          </h3>
        </button>
        <p className="text-xs text-slate-400 mt-1 tabular-nums truncate">
          {movie.language ? `${movie.language} · ` : ''}
          {movie.genre} · {formatCurrencyINR(movie.price)}
        </p>

        <div className="mt-auto pt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onWatchTrailer(movie)}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            15s Preview
          </button>

          {unlocked ? (
            <button
              type="button"
              onClick={() => onOpenWatch(movie)}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Watch &amp; Download HD
            </button>
          ) : hasPending ? (
            <button
              type="button"
              onClick={() => onOpenWatch(movie)}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              Verification Pending
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onBuy(movie)}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              <Lock className="w-3.5 h-3.5" />
              Buy Now - {formatCurrencyINR(movie.price)}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
