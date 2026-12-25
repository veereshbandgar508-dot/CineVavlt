import { AlertCircle, CheckCircle2, Clock, Play } from 'lucide-react';
import { formatCurrencyINR, formatTimestamp } from '../lib/validation';
import { Movie, PaymentRequest } from '../types';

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
  const unlockedMovies = movies.filter((m) => unlockedIds.has(m.id));

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-12">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          My Library
        </h1>
        <p className="text-sm text-slate-400 mt-1.5">
          Unlocked HD clips ready for streaming and download, plus your UPI verification history.
        </p>
      </div>

      {/* Unlocked Clips */}
      <section className="space-y-5">
        <h2 className="font-display text-xl font-semibold text-white">
          Unlocked Clips ({unlockedMovies.length})
        </h2>

        {unlockedMovies.length === 0 ? (
          <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center">
            <p className="text-sm text-slate-300">You have not unlocked any HD clips yet.</p>
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="mt-4 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Browse Catalog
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
                </div>
                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-display text-base font-semibold text-white truncate">
                    {movie.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 tabular-nums">
                    {movie.genre} · {movie.duration}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenWatch(movie)}
                    className="mt-4 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Watch & Download HD
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Payment History Table */}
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
                  <th className="py-3.5 px-5 font-medium">Clip</th>
                  <th className="py-3.5 px-5 font-medium">UTR Number</th>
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
                            Approved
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
                            Open Clip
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
