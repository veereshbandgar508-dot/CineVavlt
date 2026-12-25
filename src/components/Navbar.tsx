import { useEffect, useRef, useState } from 'react';
import { LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppView } from '../types';
import { PWAInstallButton, ShareAppButton } from './PWAInstallButton';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  onShared?: (message: string) => void;
  pendingAdminCount: number;
}

export function Navbar({
  activeView,
  onNavigate,
  onOpenAuth,
  onShared,
  pendingAdminCount,
}: NavbarProps) {
  const { user, isAdminEmail, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const navLinkClass = (active: boolean) =>
    `relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
      active ? 'text-white' : 'text-slate-400 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[#07080B]/92 backdrop-blur-md border-b border-white/[0.08]">
      {/* Top Row: Clean 3-zone header */}
      <div className="max-w-[1360px] mx-auto h-16 px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
        >
          CineVault
        </button>

        {/* Zone 2: Navigation links */}
        <nav className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={navLinkClass(activeView === 'home' || activeView === 'watch')}
          >
            Catalog
            {(activeView === 'home' || activeView === 'watch') && (
              <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#2563EB]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!user) {
                onOpenAuth();
              } else {
                onNavigate('library');
              }
            }}
            className={navLinkClass(activeView === 'library')}
          >
            My Library
            {activeView === 'library' && (
              <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#2563EB]" />
            )}
          </button>

          {isAdminEmail && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={navLinkClass(activeView === 'admin')}
            >
              Admin Panel{pendingAdminCount > 0 ? ` (${pendingAdminCount})` : ''}
              {activeView === 'admin' && (
                <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#2563EB]" />
              )}
            </button>
          )}
        </nav>

        {/* Zone 3: Primary action + desktop share/download */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <ShareAppButton onShared={onShared} />
            <PWAInstallButton variant="header" label="Download App" />
          </div>

          <div className="relative shrink-0" ref={menuRef}>
            {!user ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-950 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0F1117] hover:bg-[#171B26] border border-white/10 text-sm text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  aria-expanded={menuOpen}
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover"
                    />
                  ) : (
                    <UserIcon className="w-4 h-4 text-slate-300" />
                  )}
                  <span className="hidden lg:inline max-w-[110px] truncate text-xs">
                    {user.displayName || user.email?.split('@')[0] || 'Account'}
                  </span>
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#0F1117] border border-white/10 shadow-2xl shadow-black/60 p-3 z-50">
                    <div className="px-2 pb-3 mb-2 border-b border-white/[0.08]">
                      <p className="text-sm font-medium text-white truncate">
                        {user.displayName || 'CineVault Member'}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">{user.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setMenuOpen(false);
                        await signOut();
                        if (activeView === 'admin' || activeView === 'library') {
                          onNavigate('home');
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Compact mobile-only Download & Share strip (auto-hides Download once installed) */}
      <div className="md:hidden flex items-center justify-between gap-2 px-4 py-2 border-t border-white/[0.06] bg-[#0B0D12]">
        <ShareAppButton onShared={onShared} />
        <PWAInstallButton variant="header" label="Download App" />
      </div>
    </header>
  );
}
