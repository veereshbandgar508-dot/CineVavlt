import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Clock, ExternalLink, Loader2 } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  formatCurrencyINR,
  formatTimestamp,
  isExternalHostingLink,
  openExternalLink,
} from '../lib/validation';
import { Movie, MovieStream, PaymentRequest } from '../types';

interface MyLibraryPageProps {
  movies: Movie[];
  unlockedIds: Set<string>;
  paymentRequests: PaymentRequest[];
  onOpenWatch: (movie: Movie) => void;
  onBrowseCatalog: () => void;
}

export function MyLibraryPage({
  movies,
  unlockedIds,
  paymentRequests,
  onOpenWatch,
  onBrowseCatalog,
}: MyLibraryPageProps) {
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);
  const unlockedMovies = movies.filter((m) => unlockedIds.has(m.id));

  async function handleOpenPrivateMovie(movie: Movie) {
    setLinkFeedback(null);
    setOpeningId(movie.id);
    try {
      const snap = await getDoc(doc(db, 'movieStreams', movie.id));
      if (!snap.exists()) {
        setLinkFeedback('Private movie link is not ready yet. Please try again shortly.');
        return;
      }
      const stream = snap.data() as MovieStream;
      const targetUrl = (stream.fullVideoUrl || stream.downloadUrl || '').trim();
      if (!targetUrl) {
        setLinkFeedback('Private movie link is not available yet.');
        return;
      }
      if (isExternalHostingLink(targetUrl)) {
        openExternalLink(targetUrl);
        setLinkFeedback(`Opened private HD watch & download link for ${movie.title}.`);
      } else {
        openExternalLink(targetUrl);
        setLinkFeedback(`Opened full HD movie link for ${movie.title}.`);
      }
    } catch {
      setLinkFeedback('Could not open the movie link. Open the movie details page to retry.');
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-10">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          My Library
        </h1>
        <p className="text-sm text-slate-400 mt-1.5">
          Only your purchased movies appear here. Tap to open your unlocked full HD watch and
          download link.
        </p>
      </div>

      {linkFeedback && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-4 py-3 text-xs text-emerald-200">
          {linkFeedback}
        </div>
      )}

      {/* Unlocked Movies */}
      <section className="space-y-5">
        <h2 className="font-display text-xl font-semibold text-white">
          Purchased Movies ({unlockedMovies.length})
        </h2>

        {unlockedMovies.length === 0 ? (
          <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center">
            <p className="text-sm text-slate-300">
              You have not purchased any movies yet. Once your payment is verified, your movie
              unlocks here automatically.
            </p>
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="mt-4 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Browse Movies
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {unlockedMovies.map((movie) => (
              <div
                key={movie.id}
                className="flex flex-col rounded-xl bg-[#0F1117] border border-white/[0.08] overflow-hidden"
              >
                <div className="relative aspect-[16/10] bg-[#141722]">
                  <img
                    src={movie.backdropUrl || movie.thumbnailUrl}
                    alt={movie.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[11px] font-mono text-emerald-300">
                    Unlocked HD
                  </span>
                </div>
                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-display text-base font-semibold text-white truncate">
                    {movie.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 tabular-nums">
                    {movie.language ? `${movie.language} · ` : ''}
                    {movie.genre} · {movie.duration}
                  </p>
                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={openingId === movie.id}
                      onClick={() => void handleOpenPrivateMovie(movie)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {openingId === movie.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="w-3.5 h-3.5" />
                      )}
                      Watch Full Movie &amp; Download
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenWatch(movie)}
                      className="w-full inline-flex items-center justify-center py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Open Movie Page
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Payment History */}
      <section className="space-y-5">
        <h2 className="font-display text-xl font-semibold text-white">
          Payment Requests ({paymentRequests.length})
        </h2>

        {paymentRequests.length === 0 ? (
          <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-8 text-sm text-slate-400">
            No payment submissions yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl bg-[#0F1117] border border-white/[0.08]">
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                <tr>
                  <th className="py-3.5 px-5 font-medium">Movie</th>
                  <th className="py-3.5 px-5 font-medium">UTR / Ref</th>
                  <th className="py-3.5 px-5 font-medium">Amount</th>
                  <th className="py-3.5 px-5 font-medium">Submitted</th>
                  <th className="py-3.5 px-5 font-medium">Status</th>
                  <th className="py-3.5 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {paymentRequests.map((req) => {
                  const targetMovie = movies.find((m) => m.id === req.movieId);
                  return (
                    <tr key={req.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-4 px-5 font-medium text-white">{req.movieTitle}</td>
                      <td className="py-4 px-5 font-mono text-xs text-slate-300 tabular-nums">
                        {req.utrNumber}
                      </td>
                      <td className="py-4 px-5 text-slate-200 tabular-nums">
                        {formatCurrencyINR(req.amount)}
                      </td>
                      <td className="py-4 px-5 text-xs text-slate-400 tabular-nums">
                        {formatTimestamp(req.createdAt)}
                      </td>
                      <td className="py-4 px-5">
                        {req.status === 'approved' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Accepted
                          </span>
                        )}
                        {req.status === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                            <Clock className="w-3.5 h-3.5" />
                            Pending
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
                        {targetMovie && (
                          <button
                            type="button"
                            onClick={() => onOpenWatch(targetMovie)}
                            className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                          >
                            {req.status === 'approved' ? 'Watch Now' : 'Open'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
