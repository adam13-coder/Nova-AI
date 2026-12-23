import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Loader2, RefreshCw, Shield, Users } from 'lucide-react';
import { getAuthHeader } from '../lib/firebase';
import { loadAllUsersForAdmin } from '../lib/firestoreStore';
import type {
  AdminOverviewPayload,
  PlatformRuntimeSettings,
  ProviderId,
  UILanguage,
  UserProfileRecord,
} from '../types/nova';

interface AdminViewProps {
  lang: UILanguage;
  onSettingsUpdated: (settings: PlatformRuntimeSettings) => void;
}

export function AdminView({ lang, onSettingsUpdated }: AdminViewProps) {
  const isAr = lang === 'ar';
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; latencyMs: number; message: string }>>({});
  const [testingId, setTestingId] = useState<string | null>(null);

  const [draft, setDraft] = useState<PlatformRuntimeSettings>({
    defaultProvider: 'gemini',
    defaultChatModel: 'gemini-helium',
    defaultImageModel: 'gemini-3.1-flash-lite-image',
    maintenanceMode: false,
    updatedAt: '',
  });

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/admin/overview', { headers });
      const payload = (await res.json().catch(() => ({}))) as AdminOverviewPayload & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || `Access denied (HTTP ${res.status}).`);
      }
      setData(payload);
      setDraft(payload.settings);
      try {
        const userDocs = await loadAllUsersForAdmin();
        setUsers(userDocs);
      } catch {
        // User roster stays empty if not readable yet
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleTestProvider = async (provider: ProviderId) => {
    setTestingId(provider);
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/admin/test-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ provider }),
      });
      const result = (await res.json()) as { ok: boolean; latencyMs: number; message: string };
      setTestResults((prev) => ({ ...prev, [provider]: result }));
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, latencyMs: 0, message: 'Network error while testing provider.' },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    setSaveNotice('');
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          defaultProvider: draft.defaultProvider,
          defaultChatModel: draft.defaultChatModel,
          defaultImageModel: draft.defaultImageModel,
          maintenanceMode: draft.maintenanceMode,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        settings?: PlatformRuntimeSettings;
        error?: string;
      };
      if (!res.ok || !payload.settings) {
        throw new Error(payload.error || 'Failed to update settings.');
      }
      setDraft(payload.settings);
      onSettingsUpdated(payload.settings);
      setSaveNotice(isAr ? 'تم تحديث إعدادات المنصة على الخادم.' : 'Platform defaults updated on server.');
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#09090b] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-[calc(100vh-4rem)] bg-[#09090b] p-6 flex items-center justify-center">
        <div className="max-w-md w-full bg-[#111114] border border-red-500/25 rounded-2xl p-6 text-center space-y-3">
          <Shield className="w-7 h-7 text-red-400 mx-auto" />
          <h1 className="text-lg font-semibold text-white">
            {isAr ? 'صلاحية الإدارة مطلوبة' : 'Administrator Access Required'}
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-[calc(100vh-4rem)] bg-[#09090b] text-zinc-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {isAr ? 'لوحة الإدارة' : 'Administration Dashboard'}
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              {data?.adminEmail} · {isAr ? 'وصول محمي بتحقق الخادم' : 'Verified server-side role access'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>

        {/* Live Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: isAr ? 'طلبات المحادثة' : 'Chat Requests', value: data?.metrics.chatRequests ?? 0 },
            { label: isAr ? 'صور مولّدة' : 'Images Generated', value: data?.metrics.imageGenerations ?? 0 },
            { label: isAr ? 'عمليات تعديل الصور' : 'Image Edits', value: data?.metrics.imageEdits ?? 0 },
            {
              label: isAr ? 'أخطاء المزودين' : 'API Errors',
              value: (data?.metrics.chatErrors ?? 0) + (data?.metrics.imageErrors ?? 0),
            },
          ].map((stat) => (
            <div key={stat.label} className="p-5 rounded-xl bg-[#111114] border border-white/[0.08]">
              <p className="text-xs text-zinc-400">{stat.label}</p>
              <p className="text-3xl font-semibold text-white mt-2 tabular-nums">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Providers Live Diagnostics */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Activity className="w-4 h-4 text-violet-400" />
            <h2>{isAr ? 'حالة مزودي الذكاء الاصطناعي' : 'AI Provider Connections'}</h2>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            {(data?.providers || []).map((provider) => {
              const test = testResults[provider.id];
              return (
                <div key={provider.id} className="p-5 rounded-xl bg-[#111114] border border-white/[0.08] space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{provider.name}</p>
                      <p className={`text-xs mt-1 ${provider.configured ? 'text-violet-300' : 'text-zinc-500'}`}>
                        {provider.configured
                          ? isAr ? 'مفتاح API متاح على الخادم' : 'Server key configured'
                          : isAr ? 'غير مهيأ على الخادم' : 'Server key missing'}
                      </p>
                    </div>
                  </div>

                  {test && (
                    <p
                      className={`text-xs leading-relaxed ${
                        test.ok ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {test.message}
                      {test.latencyMs > 0 ? ` · ${test.latencyMs}ms` : ''}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleTestProvider(provider.id)}
                    disabled={testingId === provider.id}
                    className="w-full py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {testingId === provider.id
                      ? isAr ? 'جارٍ الفحص...' : 'Testing...'
                      : isAr ? 'اختبار الاتصال الحي' : 'Test Live Connection'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Platform Defaults */}
        <section className="grid lg:grid-cols-12 gap-8 pt-6 border-t border-white/[0.08]">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'الإعدادات الافتراضية للمنصة' : 'Runtime Platform Settings'}
            </h2>

            <div className="space-y-3 bg-[#111114] border border-white/[0.08] rounded-xl p-5">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {isAr ? 'نموذج المحادثة الافتراضي' : 'Default Gemini Chat Model'}
                </label>
                <select
                  value={draft.defaultChatModel}
                  onChange={(e) => setDraft((prev) => ({ ...prev, defaultChatModel: e.target.value, defaultProvider: 'gemini' }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#09090b] border border-white/10 text-xs text-white"
                >
                  <option value="gemini-helium">gemini-helium</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                  <option value="gemini-4-neon">gemini-4-neon</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {isAr ? 'نموذج الصور الافتراضي' : 'Default Image Model'}
                </label>
                <select
                  value={draft.defaultImageModel}
                  onChange={(e) => setDraft((prev) => ({ ...prev, defaultImageModel: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#09090b] border border-white/10 text-xs text-white"
                >
                  <option value="gemini-3.1-flash-lite-image">gemini-3.1-flash-lite-image</option>
                  <option value="gemini-nano-banana-3">gemini-nano-banana-3</option>
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-zinc-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.maintenanceMode}
                  onChange={(e) => setDraft((prev) => ({ ...prev, maintenanceMode: e.target.checked }))}
                  className="accent-violet-600"
                />
                <span>{isAr ? 'تفعيل وضع الصيانة لغير المشرفين' : 'Enable maintenance mode for non-admins'}</span>
              </label>

              {saveNotice && <p className="text-xs text-violet-300">{saveNotice}</p>}

              <button
                type="button"
                onClick={() => void handleSaveSettings()}
                disabled={saving}
                className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : isAr ? 'حفظ الإعدادات' : 'Save Runtime Settings'}
              </button>
            </div>
          </div>

          {/* Registered Users Table */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Users className="w-4 h-4 text-blue-400" />
              <h2>{isAr ? 'المستخدمون المسجلون' : 'Registered Users'}</h2>
            </div>

            <div className="rounded-xl bg-[#111114] border border-white/[0.08] overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-white/[0.08] text-zinc-400">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الاسم' : 'Name'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'البريد الإلكتروني' : 'Email'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'اللغة' : 'Language'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الدور' : 'Role'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                        {isAr ? 'لا توجد حسابات مسجلة بعد.' : 'No registered user profiles loaded yet.'}
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.uid} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 text-white font-medium">{u.displayName}</td>
                        <td className="px-4 py-3 text-zinc-400">{u.email || '—'}</td>
                        <td className="px-4 py-3 text-zinc-400">{u.preferredLanguage.toUpperCase()}</td>
                        <td className="px-4 py-3 text-zinc-300">{u.role}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Sanitized Server Error Logs */}
        <section className="space-y-4 pt-6 border-t border-white/[0.08]">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h2>{isAr ? 'سجل الأخطاء المنقّح' : 'Sanitized Server Error Logs'}</h2>
          </div>

          <div className="rounded-xl bg-[#111114] border border-white/[0.08] overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-white/[0.08] text-zinc-400">
                <tr>
                  <th className="text-start font-medium px-4 py-3">{isAr ? 'الوقت' : 'Timestamp'}</th>
                  <th className="text-start font-medium px-4 py-3">{isAr ? 'التصنيف' : 'Category'}</th>
                  <th className="text-start font-medium px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="text-start font-medium px-4 py-3">{isAr ? 'الرسالة' : 'Message'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {!data || data.logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                      {isAr ? 'لا توجد أخطاء مسجلة حالياً.' : 'No server errors recorded in this session.'}
                    </td>
                  </tr>
                ) : (
                  data.logs.map((log) => (
                    <tr key={log.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 text-zinc-500 whitespace-nowrap font-mono tabular-nums">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-3 text-zinc-300 whitespace-nowrap">{log.category}</td>
                      <td className="px-4 py-3 text-zinc-400 font-mono tabular-nums">{log.statusCode ?? '—'}</td>
                      <td className="px-4 py-3 text-zinc-300">{log.message}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
