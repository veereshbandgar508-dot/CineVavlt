import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Clock, Download, Loader2, Play } from 'lucide-react';
import { db } from '../lib/firebase';
import { formatCurrencyINR, formatTimestamp, parseYouTubeEmbedUrl } from '../lib/validation';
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
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [dlFeedback, setDlFeedback] = useState<string | null>(null);
  const unlockedMovies = movies.filter((m) => unlockedIds.has(m.id));

  async function handleQuickDownload(movie: Movie) {
    setDlFeedback(null);
    setDownloadingId(movie.id);
    try {
      const snap = await getDoc(doc(db, 'movieStreams', movie.id));
      if (!snap.exists()) {
        setDlFeedback('Download file is not ready yet.');
        return;
      }
      const stream = snap.data() as MovieStream;
      const filename = `${movie.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-720p.mp4`;
      if (parseYouTubeEmbedUrl(stream.downloadUrl)) {
        const a = document.createElement('a');
        a.href = stream.downloadUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setDlFeedback(`Opened hosted source for ${movie.title}.`);
        return;
      }
      try {
        const res = await fetch(stream.downloadUrl);
        if (!res.ok) throw new Error('cors');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setDlFeedback(`Download started for ${movie.title}.`);
      } catch {
        const a = document.createElement('a');
        a.href = stream.downloadUrl;
        a.download = filename;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setDlFeedback(`Opened download link for ${movie.title}.`);
      }
    } catch {
      setDlFeedback('Could not start download. Open the movie page to retry.');
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-10">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          My Library
        </h1>
        <p className="text-sm text-slate-400 mt-1.5">
          Only your purchased movies appear here for 720p / 1080p HD streaming and one-click device
          download.
        </p>
      </div>

      {dlFeedback && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-4 py-3 text-xs text-emerald-200">
          {dlFeedback}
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
              You have not purchased any movies yet. Once the admin accepts your payment, your movie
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
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[11px] font-mono text-white">
                    720p / 1080p HD
                  </span>
                </div>
                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-display text-base font-semibold text-white truncate">
                    {movie.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 tabular-nums">
                    {movie.language ? `${movie.language} · ` : ''}
                    {movie.genre} · {movie.duration} · {movie.aspectRatio || '16:9'}
                  </p>
                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenWatch(movie)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Stream HD (720p/1080p)
                    </button>
                    <button
                      type="button"
                      disabled={downloadingId === movie.id}
                      onClick={() => void handleQuickDownload(movie)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {downloadingId === movie.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      Download Movie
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
