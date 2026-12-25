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

  return (
    <article className="group flex flex-col bg-[#0F1117] rounded-xl overflow-hidden border border-white/[0.08] hover:border-white/20 transition-colors">
      {/* Poster Thumbnail (3:4 vertical cinema ratio) */}
      <button
        type="button"
        onClick={() => onOpenWatch(movie)}
        className="relative aspect-[3/4] w-full overflow-hidden bg-[#141722] text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
        aria-label={`Open ${movie.title}`}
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
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#161B29] via-[#0F1117] to-[#07080B]">
            <Film className="w-8 h-8 text-slate-600 mb-3" />
            <span className="font-display text-base font-semibold text-slate-300">
              {movie.title}
            </span>
          </div>
        )}

        {/* Measured contrast scrim at bottom */}
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0F1117] via-[#0F1117]/60 to-transparent pointer-events-none" />

        {/* Duration text tucked quietly at bottom-right */}
        <span className="absolute bottom-3 right-3 text-xs font-mono tabular-nums text-slate-100/90 drop-shadow">
          {movie.duration}
        </span>

        {/* Unlocked / Pending quiet indicator text at top-left (no pill box) */}
        {unlocked && (
          <div className="absolute inset-x-0 top-0 p-3 bg-gradient-to-b from-black/75 to-transparent flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Unlocked</span>
          </div>
        )}
        {!unlocked && hasPending && (
          <div className="absolute inset-x-0 top-0 p-3 bg-gradient-to-b from-black/75 to-transparent flex items-center gap-1.5 text-xs font-medium text-amber-300">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Pending Review</span>
          </div>
        )}
      </button>

      {/* Content zone */}
      <div className="flex flex-col flex-1 p-4">
        <button
          type="button"
          onClick={() => onOpenWatch(movie)}
          className="text-left cursor-pointer focus:outline-none"
        >
          <h3 className="font-display text-base font-semibold text-white group-hover:text-blue-300 transition-colors truncate">
            {movie.title}
          </h3>
        </button>
        <p className="text-xs text-slate-400 mt-1 tabular-nums truncate">
          {movie.genre} · {movie.releaseYear} · {formatCurrencyINR(movie.price)}
        </p>

        {/* Actions */}
        <div className="mt-auto pt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onWatchTrailer(movie)}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Watch Trailer
          </button>

          {unlocked ? (
            <button
              type="button"
              onClick={() => onOpenWatch(movie)}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Watch & Download HD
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
              Buy Full Access · {formatCurrencyINR(movie.price)}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
