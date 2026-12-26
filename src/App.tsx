import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Bell, Film, Loader2, Play, X } from 'lucide-react';
import { AdminPanel, AdminTab } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiveStatsBar } from './components/LiveStatsBar';
import { MovieCard } from './components/MovieCard';
import { MyLibraryPage } from './components/MyLibraryPage';
import { Navbar } from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentModal } from './components/PaymentModal';
import { PWAInstallButton, ShareAppButton } from './components/PWAInstallButton';
import { SupportModal } from './components/SupportModal';
import { TrailerModal, TrailerModalHandle } from './components/TrailerModal';
import { TrustBanner } from './components/TrustBanner';
import { WatchDownloadPage } from './components/WatchDownloadPage';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PREVIEW_MOVIES, STARTER_CATALOG } from './data/starterCatalog';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  showBrowserNotification,
  triggerDeviceVibration,
} from './lib/notifications';
import { openExternalLink } from './lib/validation';
import {
  AppView,
  DEFAULT_PAYEE_NAME,
  DEFAULT_UPI_ID,
  Movie,
  MovieStream,
  PaymentRequest,
  PaymentSettings,
  PublicStats,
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
  const [publicStats, setPublicStats] = useState<PublicStats>({
    totalUsers: 0,
    totalSold: 0,
  });
  const [activeOnline, setActiveOnline] = useState<number>(1);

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
  const trailerModalRef = useRef<TrailerModalHandle | null>(null);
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

  // Subscribe to public aggregate stats (App Downloads / Users & Total Movies Sold)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'stats', 'public'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PublicStats;
          setPublicStats({
            totalUsers: Number(data.totalUsers || 0),
            totalSold: Number(data.totalSold || 0),
          });
        }
      },
      () => {},
    );
    return unsubscribe;
  }, []);

  // Live anonymous presence heartbeat & active users online counter
  useEffect(() => {
    const storageKey = 'star_movies_presence_id';
    let sessionId = '';
    try {
      sessionId = window.sessionStorage.getItem(storageKey) || '';
      if (!sessionId || !/^[a-zA-Z0-9_-]{6,64}$/.test(sessionId)) {
        sessionId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        window.sessionStorage.setItem(storageKey, sessionId);
      }
    } catch {
      sessionId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }

    const presenceRef = doc(db, 'presence', sessionId);
    const beat = () => {
      void setDoc(presenceRef, {
        sessionId,
        lastActive: serverTimestamp(),
      }).catch(() => {});
    };

    beat();
    const interval = window.setInterval(beat, 45000);

    const presenceQuery = query(collection(db, 'presence'), limit(100));
    const unsubscribe = onSnapshot(
      presenceQuery,
      (snap) => {
        const cutoff = Date.now() - 2 * 60 * 1000;
        let count = 0;
        snap.docs.forEach((d) => {
          const data = d.data() as { lastActive?: { toMillis?: () => number } };
          const ms =
            data.lastActive && typeof data.lastActive.toMillis === 'function'
              ? data.lastActive.toMillis()
              : Date.now();
          if (ms >= cutoff) count += 1;
        });
        setActiveOnline(Math.max(1, count));
      },
      () => {},
    );

    const cleanup = () => {
      void deleteDoc(presenceRef).catch(() => {});
    };
    window.addEventListener('beforeunload', cleanup);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', cleanup);
      unsubscribe();
      cleanup();
    };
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

  const displayStats = useMemo<PublicStats>(() => {
    const movieSoldSum = liveMovies.reduce((sum, m) => sum + Number(m.soldCount || 0), 0);
    return {
      totalUsers: publicStats.totalUsers,
      totalSold: Math.max(publicStats.totalSold, movieSoldSum),
    };
  }, [publicStats, liveMovies]);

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

  function handleOpenTrailer(movie: Movie) {
    // Flush synchronously inside the user's click event so mobile browsers allow full unmuted audio
    flushSync(() => {
      setTrailerMovie(movie);
    });
    trailerModalRef.current?.playWithSound();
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
            {/* Clean Dark Cinematic Hero Banner (Uploaded movies appear strictly below) */}
            <section className="relative w-full overflow-hidden border-b border-white/[0.06] bg-[#07080B]">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.18),_transparent_62%)] pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-b from-[#0C111E]/90 via-[#080A10] to-[#07080B] pointer-events-none" />

              <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 text-center">
                <h1 className="font-display text-2xl sm:text-4xl lg:text-[2.75rem] font-bold text-white tracking-tight leading-[1.2] max-w-3xl mx-auto">
                  New movies and funny comedy dark romantic movies — this app Movie Star App
                </h1>
              </div>
            </section>

            {/* Live Public Stats Cards (Visible to Users & Admin) */}
            <LiveStatsBar stats={displayStats} activeOnline={activeOnline} />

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
                <div className="flex flex-col gap-6 max-w-2xl mx-auto">
                  {[0, 1, 2].map((idx) => (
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
                <div className="flex flex-col gap-6 max-w-2xl mx-auto">
                  {filteredMovies.map((movie) => (
                    <MovieCard
                      key={movie.id}
                      movie={movie}
                      unlocked={unlockedIds.has(movie.id)}
                      hasPending={hasPendingRequest(movie.id)}
                      onWatchTrailer={handleOpenTrailer}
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
            onWatchTrailer={handleOpenTrailer}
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
        ref={trailerModalRef}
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
