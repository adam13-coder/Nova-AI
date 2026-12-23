import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { WifiOff } from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AdminView } from './components/AdminView';
import { AuthModal } from './components/AuthModal';
import { ChatView } from './components/ChatView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { ImageStudioView } from './components/ImageStudioView';
import { InstallModal } from './components/InstallModal';
import { TopNav } from './components/TopNav';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { auth, getAuthHeader, testFirestoreConnection } from './lib/firebase';
import { ensureUserProfile } from './lib/firestoreStore';
import { UI_COPY } from './lib/i18n';
import type {
  AppView,
  PlatformRuntimeSettings,
  ProviderStatusInfo,
  UILanguage,
} from './types/nova';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('view');
    if (requested === 'chat' || requested === 'studio' || requested === 'admin') {
      return requested;
    }
    return 'home';
  });

  const [lang, setLang] = useState<UILanguage>(() => {
    const saved = localStorage.getItem('nova_lang');
    return saved === 'ar' ? 'ar' : 'en';
  });

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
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

  const handleToggleLang = () => setLang((prev) => (prev === 'en' ? 'ar' : 'en'));

  const handleStartPrompt = (promptText: string) => {
    setQueuedPrompt(promptText);
    setActiveView('chat');
  };

  const handleNavigate = (view: AppView) => {
    if (view === 'admin' && !isAdmin) {
      setAuthModalOpen(true);
      return;
    }
    setActiveView(view);
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#0B0D12] text-[#D1D5DB] flex flex-col">
        <TopNav
          activeView={activeView}
          onNavigate={handleNavigate}
          lang={lang}
          onToggleLang={handleToggleLang}
          user={user}
          isAdmin={isAdmin}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenAccount={() => setAccountModalOpen(true)}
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
            <AdminView
              lang={lang}
              onSettingsUpdated={(next) => setSettings(next)}
            />
          )}
        </div>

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
