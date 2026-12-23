import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import { UI_COPY } from '../lib/i18n';
import type { AppView, UILanguage } from '../types/nova';
import { BrandMark } from './BrandMark';

interface TopNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  lang: UILanguage;
  onToggleLang: () => void;
  user: User | null;
  isAdmin: boolean;
  onOpenAuth: () => void;
  onOpenAccount: () => void;
}

export function TopNav({
  activeView,
  onNavigate,
  lang,
  onToggleLang,
  user,
  isAdmin,
  onOpenAuth,
  onOpenAccount,
}: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const copy = UI_COPY[lang];
  const isAr = lang === 'ar';

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'home', label: copy.nav.home },
    { id: 'chat', label: copy.nav.chat },
    { id: 'studio', label: copy.nav.studio },
    ...(isAdmin ? [{ id: 'admin' as AppView, label: copy.nav.admin }] : []),
  ];

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-white/[0.08] glass-surface">
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8"
      >
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 text-white font-semibold tracking-tight text-base whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandMark className="w-5 h-5" />
          <span>NOVA AI</span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                activeView === item.id
                  ? 'text-white'
                  : 'hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onToggleLang}
            className="whitespace-nowrap shrink-0 py-1 text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            {isAr ? 'EN' : 'العربية'}
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onOpenAccount}
              className="px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {user.displayName?.split(' ')[0] || copy.nav.account}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {copy.nav.signIn}
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="md:hidden p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/5 transition-colors"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileOpen && (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="md:hidden border-b border-white/10 bg-[#0d0d10] px-4 py-4 space-y-2"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                activeView === item.id
                  ? 'bg-white/[0.08] text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                onToggleLang();
                setMobileOpen(false);
              }}
              className="px-3 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04]"
            >
              {isAr ? 'English (LTR)' : 'العربية (RTL)'}
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  onOpenAccount();
                  setMobileOpen(false);
                }}
                className="px-4 py-2 rounded-lg bg-white/[0.08] text-xs font-medium text-white"
              >
                {copy.nav.account}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onOpenAuth();
                  setMobileOpen(false);
                }}
                className="px-4 py-2 rounded-lg bg-violet-600 text-xs font-medium text-white"
              >
                {copy.nav.signIn}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
