import { Menu, Sparkles, User as UserIcon, X } from 'lucide-react';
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
  onOpenContactAdmin: () => void;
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
  onOpenContactAdmin,
}: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const copy = UI_COPY[lang];
  const isAr = lang === 'ar';

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'home', label: copy.nav.home },
    { id: 'chat', label: copy.nav.chat },
    { id: 'builder', label: isAr ? 'صانع الوكلاء' : 'AI Agents' },
    { id: 'studio', label: copy.nav.studio },
    ...(isAdmin ? [{ id: 'admin' as AppView, label: copy.nav.admin }] : []),
  ];

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-white/[0.08] bg-[#0B0D12]/80 backdrop-blur-xl">
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-7xl mx-auto h-full px-3.5 sm:px-6 flex items-center justify-between gap-3 sm:gap-8"
      >
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 text-white font-semibold tracking-tight text-base whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandMark className="w-5 h-5" />
          <span className="bg-gradient-to-r from-white via-zinc-200 to-violet-200 bg-clip-text text-transparent">
            NOVA AI
          </span>
        </button>

        {/* Zone 2: Desktop single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`relative whitespace-nowrap shrink-0 py-1.5 transition-colors cursor-pointer ${
                activeView === item.id ? 'text-white' : 'hover:text-zinc-200'
              }`}
            >
              <span>{item.label}</span>
              {activeView === item.id && (
                <span className="absolute inset-x-0 -bottom-[1.125rem] h-[2px] rounded-full bg-gradient-to-r from-blue-500 via-violet-500 to-slate-200" />
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={onOpenContactAdmin}
            className="whitespace-nowrap shrink-0 py-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            {isAr ? 'تواصل مع الإدارة' : 'Contact Admin'}
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="whitespace-nowrap shrink-0 py-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            {isAr ? 'EN' : 'العربية'}
          </button>
        </nav>

        {/* Zone 3: Prominent Create Agent Button & Sign In / Profile Avatar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('builder')}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-xs font-bold text-white shadow-[0_0_20px_-5px_rgba(139,92,246,0.6)] border border-violet-400/40 whitespace-nowrap shrink-0 transition-all cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
            <span className="hidden sm:inline">{isAr ? 'اصنع وكيل الذكاء الاصطناعي' : 'Create AI Agent'}</span>
            <span className="inline sm:hidden">{isAr ? 'الوكيل الذكي' : 'Agent'}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label={copy.nav.account}
              className="inline-flex items-center gap-2 ps-1.5 pe-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover border border-white/20"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-[11px] font-semibold text-white">
                  {(user.displayName || user.email || 'N')[0].toUpperCase()}
                </span>
              )}
              <span className="hidden sm:inline max-w-[100px] truncate">
                {user.displayName?.split(' ')[0] || copy.nav.account}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full bg-gradient-to-r from-blue-600 via-violet-600 to-violet-500 hover:from-blue-500 hover:to-violet-400 text-xs font-semibold text-white shadow-[0_0_20px_-6px_rgba(139,92,246,0.7)] whitespace-nowrap shrink-0 transition-all cursor-pointer"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>{copy.nav.signIn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="md:hidden p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileOpen && (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="md:hidden border-b border-white/10 bg-[#0b0b0f]/95 backdrop-blur-xl px-4 py-4 space-y-1.5 shadow-2xl nova-fade-in"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-start px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                activeView === item.id
                  ? 'bg-gradient-to-r from-violet-600/20 to-blue-600/10 border border-violet-500/30 text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onOpenContactAdmin();
              setMobileOpen(false);
            }}
            className="w-full text-start px-3.5 py-3 rounded-xl text-sm font-medium text-emerald-300 hover:text-emerald-200 hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            {isAr ? 'تواصل مع الإدارة' : 'Contact Admin'}
          </button>
          <div className="pt-3 mt-2 border-t border-white/[0.08] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                onToggleLang();
                setMobileOpen(false);
              }}
              className="px-3.5 py-2.5 rounded-xl text-xs font-medium text-zinc-200 hover:text-white bg-white/[0.06] border border-white/10 cursor-pointer"
            >
              {isAr ? 'English (LTR)' : 'العربية (RTL)'}
            </button>
            {user && (
              <button
                type="button"
                onClick={() => {
                  onOpenAccount();
                  setMobileOpen(false);
                }}
                className="px-4 py-2.5 rounded-xl bg-white/[0.08] text-xs font-medium text-white cursor-pointer"
              >
                {copy.nav.account}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
