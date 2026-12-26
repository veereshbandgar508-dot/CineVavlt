import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Bell, CheckCircle2, Clock, Film, Loader2, Lock, Play, X } from 'lucide-react';
import { AdminPanel, AdminTab } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MovieCard } from './components/MovieCard';
import { MyLibraryPage } from './components/MyLibraryPage';
import { Navbar } from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentModal } from './components/PaymentModal';
import { PWAInstallButton, ShareAppButton } from './components/PWAInstallButton';
import { SupportModal } from './components/SupportModal';
import { TrailerModal } from './components/TrailerModal';
import { TrustBanner } from './components/TrustBanner';
import { WatchDownloadPage } from './components/WatchDownloadPage';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PREVIEW_MOVIES, STARTER_CATALOG } from './data/starterCatalog';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  showBrowserNotification,
  triggerDeviceVibration,
} from './lib/notifications';
import { formatCurrencyINR, openExternalLink } from './lib/validation';
import {
  AppView,
  DEFAULT_PAYEE_NAME,
  DEFAULT_UPI_ID,
  Movie,
  MovieStream,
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

function StarMoviesApp() {
  const { user, authReady, isAdmin } = useAuth();
  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedMovieId, setSelectedMovieId] = useState<string | null>(null);
  const [languageFilter, setLanguageFilter] = useState<'All' | 'Hindi' | 'Kannada'>('All');

  // Firestore synced state (all existing records preserved)
  const [liveMovies, setLiveMovies] = useState<Movie[]>([]);
  const [moviesLoaded, setMoviesLoaded] = useState(false);
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
  const [myRequests, setMyRequests] = useState<PaymentRequest[]>([]);
  const [adminPaymentRequests, setAdminPaymentRequests] = useState<PaymentRequest[]>([]);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('movies');
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({
    upiId: DEFAULT_UPI_ID,
    payeeName: DEFAULT_PAYEE_NAME,
  });

  // Modals & action feedback
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [supportOpen, setSupportOpen] = useState(false);
  const [trailerMovie, setTrailerMovie] = useState<Movie | null>(null);
  const [checkoutMovie, setCheckoutMovie] = useState<Movie | null>(null);
  const [publishingStarter, setPublishingStarter] = useState(false);
  const [toast, setToast] = useState<{
    text: string;
    actionMovieId?: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  // Refs to detect newly added unlocks & purchases after initial load
  const seenUnlockIdsRef = useRef<Set<string> | null>(null);
  const seenAdminPaymentIdsRef = useRef<Set<string> | null>(null);
  const recentAutoUnlockIdRef = useRef<string | null>(null);
  const catalogRef = useRef<Movie[]>([]);

  function showToast(
    text: string,
    actionMovieId?: string,
    options?: { actionLabel?: string; onAction?: () => void },
  ) {
    setToast({
      text,
      actionMovieId,
      actionLabel: options?.actionLabel,
      onAction: options?.onAction,
    });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, actionMovieId || options?.onAction ? 8500 : 4000);
  }

  // Reset tracking refs on user change
  useEffect(() => {
    seenUnlockIdsRef.current = null;
    seenAdminPaymentIdsRef.current = null;
  }, [user?.uid]);

  // Subscribe to public movie catalog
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

  // Subscribe to storefront branding & checkout settings in real time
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
      () => {},
    );
    return unsubscribe;
  }, []);

  // Subscribe to signed-in user's unlocked movies + instant "Your movie is ready to watch!" notification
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

        if (seenUnlockIdsRef.current !== null) {
          for (const id of ids) {
            if (!seenUnlockIdsRef.current.has(id) && recentAutoUnlockIdRef.current !== id) {
              const unlockedMovie = catalogRef.current.find((m) => m.id === id);
              const title = unlockedMovie?.title || 'Your movie';
              const body = `Your movie is ready to watch! Tap to stream "${title}" in HD.`;
              showToast(body, id);
              triggerDeviceVibration([200, 100, 200]);
              showBrowserNotification('Your movie is ready to watch!', body, () => {
                setSelectedMovieId(id);
                setActiveView('watch');
              });
            }
          }
        }
        seenUnlockIdsRef.current = ids;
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

  // Admin real-time listener for new movie purchases + vibration & browser notification
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAdminPaymentRequests([]);
      seenAdminPaymentIdsRef.current = null;
      return;
    }
    const q = query(collection(db, 'paymentRequests'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items: PaymentRequest[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentRequest, 'id'>),
        }));
        const sorted = sortByCreatedDesc(items);
        const ids = new Set(sorted.map((item) => item.id));

        if (seenAdminPaymentIdsRef.current !== null) {
          for (const item of sorted) {
            if (!seenAdminPaymentIdsRef.current.has(item.id)) {
              const alertText = 'New Movie Purchased! Payment screenshot uploaded.';
              triggerDeviceVibration([400, 150, 400]);
              showBrowserNotification('New Movie Purchased!', alertText, () => {
                setAdminInitialTab('sales');
                setActiveView('admin');
              });
              showToast(alertText, undefined, {
                actionLabel: 'View Screenshot',
                onAction: () => {
                  setAdminInitialTab('sales');
                  setActiveView('admin');
                },
              });
              break;
            }
          }
        }
        seenAdminPaymentIdsRef.current = ids;
        setAdminPaymentRequests(sorted);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'paymentRequests');
      },
    );
    return unsubscribe;
  }, [authReady, isAdmin]);

  const catalogMovies = useMemo(
    () => (liveMovies.length > 0 ? liveMovies : PREVIEW_MOVIES),
    [liveMovies],
  );
  catalogRef.current = catalogMovies;

  const usingPreviewCatalog = moviesLoaded && liveMovies.length === 0;

  const filteredMovies = useMemo(() => {
    if (languageFilter === 'All') return catalogMovies;
    return catalogMovies.filter((m) => (m.language || 'Hindi') === languageFilter);
  }, [catalogMovies, languageFilter]);

  const heroMovie = useMemo(
    () => catalogMovies.find((m) => m.featured) || catalogMovies[0],
    [catalogMovies],
  );

  const selectedMovie = useMemo(
    () => catalogMovies.find((m) => m.id === selectedMovieId) || null,
    [catalogMovies, selectedMovieId],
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
      setAuthReason(`Sign in with your Name & Email to buy "${movie.title}".`);
      setAuthModalOpen(true);
      return;
    }
    if (movie.isPreviewOnly) {
      showToast(
        isAdmin
          ? 'Click "Publish Starter Catalog" to enable live UPI checkout.'
          : 'This movie is coming soon. Please check back once published.',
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
          language: item.movie.language || 'Hindi',
          duration: item.movie.duration,
          releaseYear: item.movie.releaseYear,
          thumbnailUrl: item.movie.thumbnailUrl,
          trailerUrl: item.movie.trailerUrl,
          price: item.movie.price,
          aspectRatio: item.movie.aspectRatio || '16:9',
          soldCount: 0,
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
      showToast('Published 5 starter movies to your live Firestore catalog.');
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
        logoUrl={paymentSettings.logoUrl}
        onNavigate={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={() => {
          setAuthReason(undefined);
          setAuthModalOpen(true);
        }}
        onShared={(msg) => showToast(msg)}
      />

      {/* In-app Notification Toast (Clickable when a movie is unlocked!) */}
      {toast && (
        <div className="fixed bottom-5 right-4 left-4 sm:left-auto sm:right-6 z-50 sm:max-w-sm rounded-xl bg-[#151A26] border border-white/15 shadow-2xl shadow-black/75 p-4 flex items-start gap-3">
          <Bell className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-white leading-snug">{toast.text}</p>
            {(toast.actionMovieId || toast.onAction) && (
              <button
                type="button"
                onClick={() => {
                  const id = toast.actionMovieId;
                  const customAction = toast.onAction;
                  setToast(null);
                  if (customAction) {
                    customAction();
                  } else if (id) {
                    setSelectedMovieId(id);
                    setActiveView('watch');
                  }
                }}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                {toast.actionLabel || 'Watch Now'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'home' && (
          <>
            {/* Widescreen Featured Hero Spotlight */}
            {heroMovie && (
              <section className="relative w-full overflow-hidden border-b border-white/[0.06]">
                <div className="relative min-h-[440px] sm:min-h-[520px] lg:min-h-[580px] flex items-end">
                  <img
                    src={heroMovie.backdropUrl || heroMovie.thumbnailUrl}
                    alt={heroMovie.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/55 to-[#07080B]/20" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#07080B]/95 via-[#07080B]/60 to-transparent" />

                  <div className="relative z-10 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-16">
                    <div className="max-w-xl">
                      <p className="text-xs sm:text-sm font-medium text-blue-300 tabular-nums">
                        Featured
                        {heroMovie.language ? ` · ${heroMovie.language}` : ''} · {heroMovie.genre} ·{' '}
                        {heroMovie.duration} · Sold: {heroMovie.soldCount ?? 0}
                      </p>
                      <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-white tracking-tight mt-3 leading-[1.05]">
                        {heroMovie.title}
                      </h1>
                      <p className="text-sm sm:text-base text-slate-300 leading-relaxed mt-3.5 max-w-lg">
                        {heroMovie.synopsis}
                      </p>

                      <div className="mt-6 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setTrailerMovie(heroMovie)}
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white hover:bg-slate-100 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          15s Preview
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
                            Verification Pending
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenBuy(heroMovie)}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                          >
                            <Lock className="w-4 h-4" />
                            Buy Now - {formatCurrencyINR(heroMovie.price)}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Prominent Home Screen Trust Banner */}
            <TrustBanner />

            {/* Admin one-click starter publish banner if catalog is empty */}
            {usingPreviewCatalog && isAdmin && (
              <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 pt-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#0F1117] border border-[#2563EB]/35 p-5">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      Activate Your Live Catalog
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Publish these 5 curated movies (16:9 & 9:16 ratios, 720p HD streams) to
                      Firestore to enable real UPI checkout and instant unlocks.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePublishStarterFromHome()}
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

            {/* Movies Grid */}
            <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-7">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Latest Movies
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Watch the 15-second preview and unlock 720p / 1080p HD streaming & device
                    download.
                  </p>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {(
                    [
                      { id: 'All', label: 'All' },
                      { id: 'Hindi', label: 'Hindi Movies' },
                      { id: 'Kannada', label: 'Kannada Movies' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setLanguageFilter(tab.id)}
                      className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        languageFilter === tab.id
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#0F1117] border border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {!moviesLoaded ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="aspect-video rounded-xl bg-[#0F1117] border border-white/[0.06] animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredMovies.length === 0 ? (
                <div className="rounded-xl bg-[#0F1117] border border-white/[0.08] p-10 text-center text-sm text-slate-400">
                  No {languageFilter === 'All' ? '' : `${languageFilter} `}movies added yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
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
            paymentRequests={adminPaymentRequests}
            initialTab={adminInitialTab}
          />
        )}
      </main>

      <footer className="border-t border-white/[0.06] bg-[#07080B] py-8 mt-8">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Star Movies. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <ShareAppButton onShared={(msg) => showToast(msg)} />
            <PWAInstallButton variant="subtle" label="Download App" />
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Support / Help
            </button>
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

      <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />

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
        alreadyUnlocked={checkoutMovie ? unlockedIds.has(checkoutMovie.id) : false}
        onClose={() => setCheckoutMovie(null)}
        onSubmitted={async (submittedMovie, autoUnlocked) => {
          recentAutoUnlockIdRef.current = submittedMovie.id;
          setTimeout(() => {
            if (recentAutoUnlockIdRef.current === submittedMovie.id) {
              recentAutoUnlockIdRef.current = null;
            }
          }, 5000);
          setCheckoutMovie(null);
          setSelectedMovieId(submittedMovie.id);
          setActiveView('watch');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          showToast(
            autoUnlocked
              ? 'Payment Verified! Opening your movie...'
              : 'Payment request submitted! Waiting for admin approval.',
            autoUnlocked ? submittedMovie.id : undefined,
          );

          if (autoUnlocked && !submittedMovie.isPreviewOnly) {
            try {
              const streamSnap = await getDoc(doc(db, 'movieStreams', submittedMovie.id));
              if (streamSnap.exists()) {
                const stream = streamSnap.data() as MovieStream;
                const launchUrl = (stream.fullVideoUrl || stream.downloadUrl || '').trim();
                if (launchUrl) {
                  openExternalLink(launchUrl);
                }
              }
            } catch (err) {
              console.error('Could not auto-launch movie link:', err);
            }
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <StarMoviesApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
