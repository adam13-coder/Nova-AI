import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { WifiOff } from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AdminView } from './components/AdminView';
import { AgentBuilderView } from './components/AgentBuilderView';
import { AuthModal } from './components/AuthModal';
import { ChatView } from './components/ChatView';
import { ContactAdminModal } from './components/ContactAdminModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { ImageStudioView } from './components/ImageStudioView';
import { InstallModal } from './components/InstallModal';
import { LiveDemoAgentModal } from './components/LiveDemoAgentModal';
import { PrivacyTermsModal } from './components/PrivacyTermsModal';
import { PublicAgentView } from './components/PublicAgentView';
import { TopNav } from './components/TopNav';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { auth, getAuthHeader, testFirestoreConnection } from './lib/firebase';
import { ensureUserProfile, trackUniqueVisitorSession } from './lib/firestoreStore';
import { UI_COPY } from './lib/i18n';
import type {
  AppView,
  PlatformRuntimeSettings,
  ProviderStatusInfo,
  UILanguage,
} from './types/nova';

function getInitialRoute(): { view: AppView; agentId: string | null; isEmbed: boolean } {
  if (typeof window === 'undefined') return { view: 'chat', agentId: null, isEmbed: false };
  const pathname = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const isEmbed = params.get('embed') === 'true' || params.get('embed') === '1';

  // Support /agent/:agentId or ?agentId=...
  const agentPathMatch = pathname.match(/^\/agent\/([^/]+)/);
  if (agentPathMatch) {
    return { view: 'agent', agentId: decodeURIComponent(agentPathMatch[1]), isEmbed };
  }
  const agentQueryId = params.get('agentId');
  if (agentQueryId) {
    return { view: 'agent', agentId: agentQueryId, isEmbed };
  }

  if (pathname === '/agent-builder' || pathname === '/agent-builder/') {
    return { view: 'builder', agentId: null, isEmbed };
  }

  const requested = params.get('view');
  if (requested === 'home' || requested === 'studio' || requested === 'admin' || requested === 'builder') {
    return { view: requested, agentId: null, isEmbed };
  }
  return { view: 'chat', agentId: null, isEmbed };
}

export default function App() {
  const [route, setRoute] = useState(getInitialRoute);
  const activeView = route.view;
  const activeAgentId = route.agentId;
  const isEmbed = route.isEmbed;

  const [lang, setLang] = useState<UILanguage>(() => {
    const saved = localStorage.getItem('nova_lang');
    return saved === 'ar' ? 'ar' : 'en';
  });

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [contactAdminModalOpen, setContactAdminModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);

  const [providers, setProviders] = useState<ProviderStatusInfo[]>([]);
  const [settings, setSettings] = useState<PlatformRuntimeSettings>({
    defaultProvider: 'gemini',
    defaultChatModel: 'gemini-3.5-flash-lite',
    defaultImageModel: 'gemini-3.1-flash-lite-image',
    maintenanceMode: false,
    updatedAt: '',
  });

  const { isInstalled, isIOS, showGuide, setShowGuide, triggerInstall } = usePWAInstall();
  const isOnline = useOnlineStatus();

  // Track unique visitor session on boot
  useEffect(() => {
    void trackUniqueVisitorSession();
  }, []);

  // Persist language choice & document direction
  useEffect(() => {
    localStorage.setItem('nova_lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Test Firestore connection on boot
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Load real provider availability from server
  useEffect(() => {
    fetch('/api/providers')
      .then((res) => res.json())
      .then((payload: { providers?: ProviderStatusInfo[]; defaults?: PlatformRuntimeSettings }) => {
        if (payload.providers) setProviders(payload.providers);
        if (payload.defaults) setSettings(payload.defaults);
      })
      .catch(() => undefined);
  }, []);

  // Track Firebase auth & verify server-side admin role
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        return;
      }

      try {
        await ensureUserProfile(currentUser, lang);
      } catch {
        // Non-blocking on profile sync failure
      }

      try {
        const headers = await getAuthHeader();
        const res = await fetch('/api/auth/session', { headers });
        const payload = (await res.json()) as { user?: { isAdmin?: boolean } | null };
        setIsAdmin(Boolean(payload.user?.isAdmin));
      } catch {
        setIsAdmin(false);
      }
    });
    return unsub;
  }, []);

  // Keep route synced on browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setRoute(getInitialRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleToggleLang = () => setLang((prev) => (prev === 'en' ? 'ar' : 'en'));

  const handleStartPrompt = (promptText: string) => {
    setQueuedPrompt(promptText);
    handleNavigate('chat');
  };

  const handleNavigate = (view: AppView) => {
    if (view === 'admin' && !isAdmin) {
      setAuthModalOpen(true);
      return;
    }
    setRoute({ view, agentId: null, isEmbed: false });
    const url = new URL(window.location.href);
    url.pathname = '/';
    if (view === 'chat') {
      url.search = '';
    } else {
      url.search = `?view=${view}`;
    }
    window.history.pushState({}, '', url.toString());
  };

  const handleOpenAgent = (agentId: string) => {
    setRoute({ view: 'agent', agentId, isEmbed: false });
    window.history.pushState({}, '', `/agent/${agentId}`);
  };

  // If viewing a public agent directly (or inside an iframe embed)
  if (activeView === 'agent' && activeAgentId) {
    return (
      <ErrorBoundary>
        <PublicAgentView
          agentId={activeAgentId}
          lang={lang}
          isEmbed={isEmbed}
          user={user}
          onRequestAuth={() => setAuthModalOpen(true)}
          onBackToApp={() => handleNavigate('chat')}
        />
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          lang={lang}
          onSignedIn={() => undefined}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-[100dvh] bg-[#0B0D12] text-[#D1D5DB] flex flex-col">
        <TopNav
          activeView={activeView}
          onNavigate={handleNavigate}
          lang={lang}
          onToggleLang={handleToggleLang}
          user={user}
          isAdmin={isAdmin}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenAccount={() => setAccountModalOpen(true)}
          onOpenContactAdmin={() => setContactAdminModalOpen(true)}
        />

        {!isOnline && (
          <div
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200 flex items-center justify-center gap-2"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>{UI_COPY[lang].offline}</span>
          </div>
        )}

        <div className="flex-1">
          {activeView === 'home' && (
            <HomeView
              lang={lang}
              isInstalled={isInstalled}
              onInstallClick={() => void triggerInstall()}
              onNavigate={handleNavigate}
              onStartPrompt={handleStartPrompt}
              onOpenDemo={() => setDemoModalOpen(true)}
              providers={providers}
            />
          )}

          {activeView === 'chat' && (
            <ChatView
              lang={lang}
              user={user}
              providers={providers}
              defaultProvider={settings.defaultProvider}
              defaultModel={settings.defaultChatModel}
              queuedPrompt={queuedPrompt}
              onClearQueuedPrompt={() => setQueuedPrompt(null)}
              onRequestAuth={() => setAuthModalOpen(true)}
              onNavigateToBuilder={() => handleNavigate('builder')}
            />
          )}

          {activeView === 'builder' && (
            <AgentBuilderView
              lang={lang}
              user={user}
              isAdmin={isAdmin}
              onRequestAuth={() => setAuthModalOpen(true)}
              onOpenAgent={handleOpenAgent}
              onOpenContactAdmin={() => setContactAdminModalOpen(true)}
            />
          )}

          {activeView === 'studio' && (
            <ImageStudioView
              lang={lang}
              user={user}
              defaultImageModel={settings.defaultImageModel}
              cacheVersion={cacheVersion}
            />
          )}

          {activeView === 'admin' && (
            isAdmin ? (
              <AdminView
                lang={lang}
                onSettingsUpdated={(next) => setSettings(next)}
              />
            ) : (
              <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-[calc(100vh-4rem)] bg-[#09090b] p-6 flex items-center justify-center">
                <div className="max-w-md w-full bg-[#111114] border border-red-500/25 rounded-2xl p-6 text-center space-y-3">
                  <h1 className="text-lg font-semibold text-white">
                    {lang === 'ar' ? 'صلاحية الإدارة مطلوبة' : 'Administrator Access Required'}
                  </h1>
                  <p className="text-xs text-zinc-400">
                    {lang === 'ar'
                      ? 'هذه الصفحة مخصصة فقط لإدارة المنصة.'
                      : 'This page is restricted to platform administrators.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    {lang === 'ar' ? 'تسجيل الدخول بحساب المشرف' : 'Sign in as Admin'}
                  </button>
                </div>
              </div>
            )
          )}
        </div>

        <footer
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="shrink-0 border-t border-white/[0.08] bg-[#090B10] px-4 sm:px-6 py-4 text-xs text-zinc-400"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center sm:justify-between gap-3">
            <span className="text-zinc-500">© {new Date().getFullYear()} Nova AI</span>
            <div className="flex flex-wrap items-center justify-center gap-5">
              <button
                type="button"
                onClick={() => setPrivacyModalOpen(true)}
                className="hover:text-white transition-colors cursor-pointer"
              >
                {lang === 'ar' ? 'سياسة الخصوصية وشروط الاستخدام' : 'Privacy & Terms'}
              </button>
              <button
                type="button"
                onClick={() => setContactAdminModalOpen(true)}
                className="hover:text-emerald-300 transition-colors cursor-pointer"
              >
                {lang === 'ar' ? 'تواصل مع الإدارة' : 'Contact Admin'}
              </button>
            </div>
          </div>
        </footer>

        <InstallModal
          open={showGuide}
          onClose={() => setShowGuide(false)}
          isIOS={isIOS}
          lang={lang}
        />

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          lang={lang}
          onSignedIn={() => undefined}
        />

        <ContactAdminModal
          open={contactAdminModalOpen}
          onClose={() => setContactAdminModalOpen(false)}
          user={user}
          lang={lang}
        />

        <PrivacyTermsModal
          open={privacyModalOpen}
          onClose={() => setPrivacyModalOpen(false)}
        />

        <LiveDemoAgentModal
          open={demoModalOpen}
          onClose={() => setDemoModalOpen(false)}
          onStartBuilder={() => handleNavigate('builder')}
        />

        {user && (
          <AccountModal
            open={accountModalOpen}
            onClose={() => setAccountModalOpen(false)}
            user={user}
            isAdmin={isAdmin}
            lang={lang}
            onLangChange={setLang}
            onCacheCleared={() => setCacheVersion((v) => v + 1)}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
