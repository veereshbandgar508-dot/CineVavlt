import { useEffect, useRef, useState } from 'react';
import { LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppView } from '../types';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  pendingAdminCount: number;
}

export function Navbar({ activeView, onNavigate, onOpenAuth, pendingAdminCount }: NavbarProps) {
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
    <header className="sticky top-0 z-40 h-16 bg-[#07080B]/90 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
        >
          CineVault
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="flex items-center gap-6 sm:gap-8 overflow-x-auto no-scrollbar">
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

        {/* Zone 3: Single primary action */}
        <div className="relative shrink-0" ref={menuRef}>
          {!user ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              Sign In
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#0F1117] hover:bg-[#171B26] border border-white/10 text-sm text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                <span className="hidden sm:inline max-w-[120px] truncate">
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
    </header>
  );
}
