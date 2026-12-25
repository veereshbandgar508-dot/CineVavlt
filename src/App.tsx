import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CheckCircle2, Clock, Film, Loader2, Lock, Play } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MovieCard } from './components/MovieCard';
import { MyLibraryPage } from './components/MyLibraryPage';
import { Navbar } from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentModal } from './components/PaymentModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TrailerModal } from './components/TrailerModal';
import { WatchDownloadPage } from './components/WatchDownloadPage';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PREVIEW_MOVIES, STARTER_CATALOG } from './data/starterCatalog';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { formatCurrencyINR } from './lib/validation';
import {
  AppView,
  DEFAULT_PAYEE_NAME,
  DEFAULT_UPI_ID,
  Movie,
  PaymentRequest,
  PaymentSettings,
} from './types';

function sortByCreatedDesc(items: PaymentRequest[]): PaymentRequest[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

function CineVaultApp() {
  const { user, authReady, isAdmin } = useAuth();
  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedMovieId, setSelectedMovieId] = useState<string | null>(null);
  const [genreFilter, setGenreFilter] = useState<string>('All');

  // Firestore synced state
  const [liveMovies, setLiveMovies] = useState<Movie[]>([]);
  const [moviesLoaded, setMoviesLoaded] = useState(false);
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
  const [myRequests, setMyRequests] = useState<PaymentRequest[]>([]);
  const [allRequests, setAllRequests] = useState<PaymentRequest[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({
    upiId: DEFAULT_UPI_ID,
    payeeName: DEFAULT_PAYEE_NAME,
  });

  // Modals & action feedback
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [trailerMovie, setTrailerMovie] = useState<Movie | null>(null);
  const [checkoutMovie, setCheckoutMovie] = useState<Movie | null>(null);
  const [publishingStarter, setPublishingStarter] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }

  // Subscribe to public movie catalog (live updates when admin adds/edits clips)
  useEffect(() => {
    const moviesQuery = query(collection(db, 'movies'), limit(50));
    const unsubscribe = onSnapshot(
      moviesQuery,
      (snap) => {
        const docs: Movie[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Movie, 'id'>),
        }));
        docs.sort((a, b) => {
          if (a.featured !== b.featured) return a.featured ? -1 : 1;
          const aMs =
            a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bMs =
            b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
        setLiveMovies(docs);
        setMoviesLoaded(true);
      },
      (error) => {
        console.error('Movies listener error:', error);
        setMoviesLoaded(true);
      },
    );
    return unsubscribe;
  }, []);

  // Subscribe to storefront UPI payment settings in real time (reflects uploaded QR & UPI ID immediately)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'payment'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PaymentSettings;
          if (data.upiId && data.payeeName) {
            setPaymentSettings(data);
          }
        }
      },
      () => {
        // retain defaults if not yet configured
      },
    );
    return unsubscribe;
  }, []);

  // Subscribe to signed-in user's unlocked movies
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setUnlockedIds(new Set());
      return;
    }
    const unlockPath = `users/${uid}/unlockedMovies`;
    const q = query(collection(db, unlockPath), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach((d) => ids.add(d.id));
        setUnlockedIds(ids);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, unlockPath);
      },
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Subscribe to signed-in user's own payment requests
  useEffect(() => {
    if (!authReady || !uid) {
      setMyRequests([]);
      return;
    }
    const q = query(
      collection(db, 'paymentRequests'),
      where('userId', '==', uid),
      limit(50),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items: PaymentRequest[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentRequest, 'id'>),
        }));
        setMyRequests(sortByCreatedDesc(items));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'paymentRequests');
      },
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Subscribe to all payment requests for verified Admin
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAllRequests([]);
      return;
    }
    const q = query(collection(db, 'paymentRequests'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items: PaymentRequest[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentRequest, 'id'>),
        }));
        setAllRequests(sortByCreatedDesc(items));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'paymentRequests');
      },
    );
    return unsubscribe;
  }, [authReady, isAdmin]);

  // Use live Firestore catalog when populated, or show preview artwork until admin publishes
  const catalogMovies = useMemo(
    () => (liveMovies.length > 0 ? liveMovies : PREVIEW_MOVIES),
    [liveMovies],
  );
  const usingPreviewCatalog = moviesLoaded && liveMovies.length === 0;

  const genres = useMemo(() => {
    const set = new Set<string>(['All']);
    catalogMovies.forEach((m) => set.add(m.genre));
    return Array.from(set);
  }, [catalogMovies]);

  const filteredMovies = useMemo(() => {
    if (genreFilter === 'All') return catalogMovies;
    return catalogMovies.filter((m) => m.genre === genreFilter);
  }, [catalogMovies, genreFilter]);

  const heroMovie = useMemo(
    () => catalogMovies.find((m) => m.featured) || catalogMovies[0],
    [catalogMovies],
  );

  const selectedMovie = useMemo(
    () => catalogMovies.find((m) => m.id === selectedMovieId) || null,
    [catalogMovies, selectedMovieId],
  );

  const pendingAdminCount = useMemo(
    () => allRequests.filter((r) => r.status === 'pending').length,
    [allRequests],
  );

  function getLatestRequest(movieId: string): PaymentRequest | null {
    return myRequests.find((r) => r.movieId === movieId) || null;
  }

  function hasPendingRequest(movieId: string): boolean {
    const req = getLatestRequest(movieId);
    return Boolean(req && req.status === 'pending' && !unlockedIds.has(movieId));
  }

  function handleOpenBuy(movie: Movie) {
    if (!user) {
      setAuthReason(`Sign in to unlock "${movie.title}" in Full HD.`);
      setAuthModalOpen(true);
      return;
    }
    if (movie.isPreviewOnly) {
      showToast(
        isAdmin
          ? 'Click "Publish Starter Catalog" to activate live UPI checkout.'
          : 'This clip is coming soon. Please check back once published.',
      );
      return;
    }
    setCheckoutMovie(movie);
  }

  function handleOpenWatch(movie: Movie) {
    setSelectedMovieId(movie.id);
    setActiveView('watch');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handlePublishStarterFromHome() {
    if (!user || !isAdmin) return;
    setPublishingStarter(true);
    try {
      const batch = writeBatch(db);
      for (const item of STARTER_CATALOG) {
        const movieRef = doc(db, 'movies', item.movie.id);
        const streamRef = doc(db, 'movieStreams', item.movie.id);
        const movieData: Record<string, unknown> = {
          title: item.movie.title,
          synopsis: item.movie.synopsis,
          genre: item.movie.genre,
          duration: item.movie.duration,
          releaseYear: item.movie.releaseYear,
          thumbnailUrl: item.movie.thumbnailUrl,
          trailerUrl: item.movie.trailerUrl,
          price: item.movie.price,
          featured: item.movie.featured,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (item.movie.backdropUrl) {
          movieData.backdropUrl = item.movie.backdropUrl;
        }
        batch.set(movieRef, movieData);
        batch.set(streamRef, {
          ...item.stream,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast('Published 5 starter movie clips to your live Firestore catalog.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'movies');
    } finally {
      setPublishingStarter(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#07080B] text-[#F1F5F9]">
      <Navbar
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={() => {
          setAuthReason(undefined);
          setAuthModalOpen(true);
        }}
        pendingAdminCount={pendingAdminCount}
      />

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl bg-[#151A26] border border-white/15 shadow-2xl shadow-black/70 px-4 py-3 text-sm text-white">
          {toast}
        </div>
      )}

      <main className="flex-1">
        {activeView === 'home' && (
          <>
            {/* Widescreen Featured Hero Spotlight */}
            {heroMovie && (
              <section className="relative w-full overflow-hidden border-b border-white/[0.06]">
                <div className="relative min-h-[460px] sm:min-h-[540px] lg:min-h-[600px] flex items-end">
                  <img
                    src={heroMovie.backdropUrl || heroMovie.thumbnailUrl}
                    alt={heroMovie.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  {/* Measured gradient scrims for guaranteed >=4.5:1 text contrast */}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/55 to-[#07080B]/20" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#07080B]/95 via-[#07080B]/60 to-transparent" />

                  <div className="relative z-10 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16 lg:py-20">
                    <div className="max-w-xl">
                      <p className="text-sm font-medium text-blue-300 tabular-nums">
                        Featured Release · {heroMovie.genre} · {heroMovie.releaseYear} · {heroMovie.duration}
                      </p>
                      <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-white tracking-tight mt-3 leading-[1.05]">
                        {heroMovie.title}
                      </h1>
                      <p className="text-base text-slate-300 leading-relaxed mt-4 max-w-lg">
                        {heroMovie.synopsis}
                      </p>

                      <div className="mt-7 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setTrailerMovie(heroMovie)}
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white hover:bg-slate-100 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          Watch Trailer
                        </button>

                        {unlockedIds.has(heroMovie.id) ? (
                          <button
                            type="button"
                            onClick={() => handleOpenWatch(heroMovie)}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Watch & Download HD
                          </button>
                        ) : hasPendingRequest(heroMovie.id) ? (
                          <button
                            type="button"
                            onClick={() => handleOpenWatch(heroMovie)}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Clock className="w-4 h-4" />
                            Payment Verification Pending
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenBuy(heroMovie)}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                          >
                            <Lock className="w-4 h-4" />
                            Buy Full Access · {formatCurrencyINR(heroMovie.price)}
                          </button>
                        )}

                        <PWAInstallButton variant="subtle" />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Admin one-click starter publish banner if Firestore catalog is currently empty */}
            {usingPreviewCatalog && isAdmin && (
              <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 pt-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#0F1117] border border-[#2563EB]/35 p-5">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      Activate Your Live Catalog
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      You are viewing preview clips. Publish these 5 curated clips and their Full HD
                      stream entries to Firestore to enable real UPI checkout and approvals.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePublishStarterFromHome}
                    disabled={publishingStarter}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {publishingStarter ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Film className="w-4 h-4" />
                    )}
                    Publish Starter Catalog
                  </button>
                </div>
              </section>
            )}

            {/* Movie Clips Grid */}
            <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Movie Clips
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Stream free trailers and unlock Full HD downloads for ₹399 per clip.
                  </p>
                </div>

                {/* Interactive genre filter tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {genres.map((genre) => (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => setGenreFilter(genre)}
                      className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        genreFilter === genre
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#0F1117] border border-white/[0.08] text-slate-400 hover:text-white'
                      }`}
                    >
                      {genre}
                    </button>
                  ))}
                </div>
              </div>

              {!moviesLoaded ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="aspect-[3/4] rounded-xl bg-[#0F1117] border border-white/[0.06] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
                  {filteredMovies.map((movie) => (
                    <MovieCard
                      key={movie.id}
                      movie={movie}
                      unlocked={unlockedIds.has(movie.id)}
                      hasPending={hasPendingRequest(movie.id)}
                      onWatchTrailer={(m) => setTrailerMovie(m)}
                      onBuy={handleOpenBuy}
                      onOpenWatch={handleOpenWatch}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeView === 'watch' && selectedMovie && (
          <WatchDownloadPage
            movie={selectedMovie}
            unlocked={unlockedIds.has(selectedMovie.id)}
            latestRequest={getLatestRequest(selectedMovie.id)}
            onBack={() => setActiveView('home')}
            onBuy={handleOpenBuy}
            onWatchTrailer={(m) => setTrailerMovie(m)}
          />
        )}

        {activeView === 'library' && (
          <MyLibraryPage
            movies={catalogMovies}
            unlockedIds={unlockedIds}
            paymentRequests={myRequests}
            onOpenWatch={handleOpenWatch}
            onBrowseCatalog={() => setActiveView('home')}
          />
        )}

        {activeView === 'admin' && (
          <AdminPanel
            movies={liveMovies}
            paymentSettings={paymentSettings}
            allRequests={allRequests}
          />
        )}
      </main>

      <footer className="border-t border-white/[0.06] bg-[#07080B] py-8 mt-8">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} CineVault. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <PWAInstallButton variant="subtle" />
            <button
              type="button"
              onClick={() => setActiveView('home')}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => {
                if (!user) setAuthModalOpen(true);
                else setActiveView('library');
              }}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              My Library
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        reason={authReason}
      />

      <TrailerModal
        movie={trailerMovie}
        unlocked={trailerMovie ? unlockedIds.has(trailerMovie.id) : false}
        hasPending={trailerMovie ? hasPendingRequest(trailerMovie.id) : false}
        onClose={() => setTrailerMovie(null)}
        onBuy={handleOpenBuy}
        onOpenWatch={handleOpenWatch}
      />

      <PaymentModal
        movie={checkoutMovie}
        paymentSettings={paymentSettings}
        onClose={() => setCheckoutMovie(null)}
        onSubmitted={(submittedMovie) => {
          setCheckoutMovie(null);
          setSelectedMovieId(submittedMovie.id);
          setActiveView('watch');
          showToast('Payment submitted. Verification is pending admin approval.');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CineVaultApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
