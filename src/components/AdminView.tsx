import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Check,
  CreditCard,
  Eye,
  Globe,
  Loader2,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getAuthHeader } from '../lib/firebase';
import {
  deleteAIAgent,
  loadAllAgentsForAdmin,
  loadAllSubscriptions,
  loadAllSupportMessages,
  loadAllUsersForAdmin,
  loadSiteStats,
  markSupportMessageResolved,
  updateSubscriptionStatus,
} from '../lib/firestoreStore';
import type {
  AdminOverviewPayload,
  AIAgentRecord,
  PlatformRuntimeSettings,
  ProviderId,
  SubscriptionRecord,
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
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [agents, setAgents] = useState<AIAgentRecord[]>([]);
  const [supportMsgs, setSupportMsgs] = useState<Array<{ id: string; userId: string; name: string; contactInfo: string; message: string; status: string; createdAt: number }>>([]);
  const [totalVisits, setTotalVisits] = useState(1);

  const [activeTab, setActiveTab] = useState<'subscriptions' | 'agents' | 'messages' | 'users'>('subscriptions');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteAgentId, setConfirmDeleteAgentId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; latencyMs: number; message: string }>>({});
  const [testingId, setTestingId] = useState<string | null>(null);

  const [draft, setDraft] = useState<PlatformRuntimeSettings>({
    defaultProvider: 'gemini',
    defaultChatModel: 'gemini-3.5-flash-lite',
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
        const [userDocs, subs, agentList, msgs, stats] = await Promise.all([
          loadAllUsersForAdmin(),
          loadAllSubscriptions(),
          loadAllAgentsForAdmin(),
          loadAllSupportMessages(),
          loadSiteStats(),
        ]);
        setUsers(userDocs);
        setSubscriptions(subs);
        setAgents(agentList);
        setSupportMsgs(msgs);
        setTotalVisits(stats.totalVisits);
      } catch (err) {
        console.warn('Failed to load secondary admin data collections:', err);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setActionNotice({ type, text });
    setTimeout(() => setActionNotice(null), 3500);
  };

  const handleUpdateSubStatus = async (sub: SubscriptionRecord, nextStatus: 'active' | 'rejected' | 'revoked') => {
    setTogglingId(sub.id);
    try {
      await updateSubscriptionStatus(sub.id, sub.userId, nextStatus);
      setSubscriptions((prev) =>
        prev.map((s) => (s.id === sub.id ? { ...s, status: nextStatus } : s))
      );
      showNotice(
        'ok',
        nextStatus === 'active'
          ? (isAr ? 'تم تفعيل الاشتراك لمدة 30 يوماً بنجاح.' : 'Subscription activated for 30 days.')
          : nextStatus === 'rejected'
          ? (isAr ? 'تم رفض الطلب.' : 'Request rejected.')
          : (isAr ? 'تم تعطيل الاشتراك.' : 'Subscription revoked.')
      );
    } catch {
      showNotice('err', isAr ? 'فشل تحديث حالة الاشتراك.' : 'Failed to update subscription status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    try {
      await deleteAIAgent(agentId);
      setAgents((prev) => prev.filter((a) => a.id !== agentId));
      setConfirmDeleteAgentId(null);
      showNotice('ok', isAr ? 'تم حذف الوكيل بنجاح.' : 'Agent deleted.');
    } catch {
      showNotice('err', isAr ? 'تعذر حذف الوكيل.' : 'Failed to delete agent.');
    }
  };

  const handleResolveMsg = async (msgId: string) => {
    try {
      await markSupportMessageResolved(msgId);
      setSupportMsgs((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, status: 'resolved' } : m))
      );
      showNotice('ok', isAr ? 'تم إغلاق الرسالة كمُعالَجة.' : 'Message marked resolved.');
    } catch {
      showNotice('err', isAr ? 'فشل تحديث حالة الرسالة.' : 'Failed to resolve message.');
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

  // KPI Calculations
  const activeSubsCount = subscriptions.filter((s) => s.status === 'active').length;
  const pendingSubsCount = subscriptions.filter((s) => s.status === 'pending').length;
  const totalRevenue = activeSubsCount * 250;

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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold mb-2">
              <Shield className="w-3.5 h-3.5" />
              <span>{isAr ? 'لوحة تحكم المشرف المحمية' : 'Secured Admin Dashboard'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {isAr ? 'إدارة منصة Nova AI الشاملة' : 'Nova AI Master Administration'}
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              {data?.adminEmail} · {isAr ? 'متحقق بامتيازات الإدارة العليا' : 'Verified admin role access'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تحديث البيانات' : 'Refresh'}</span>
          </button>
        </div>

        {/* Top Real-Time KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Total Visitors */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-950/30 via-[#13131A] to-[#0D0D12] border border-blue-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">{isAr ? 'إجمالي زوار التطبيق' : 'Total App Visitors'}</span>
              <Globe className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-white tracking-tight font-mono">
              {totalVisits.toLocaleString()}
            </div>
            <span className="text-[10px] text-blue-300 block">
              {isAr ? 'جلسات متفريدة محسوبة بدقة' : 'Unique session tracked'}
            </span>
          </div>

          {/* Card 2: Registered Users */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-violet-950/30 via-[#13131A] to-[#0D0D12] border border-violet-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">{isAr ? 'المستخدمون المسجلون' : 'Registered Users'}</span>
              <Users className="w-4 h-4 text-violet-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-white tracking-tight font-mono">
              {users.length}
            </div>
            <span className="text-[10px] text-violet-300 block">
              {isAr ? 'حسابات مستخدمين نشطة' : 'Active user accounts'}
            </span>
          </div>

          {/* Card 3: Created Agents */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-950/30 via-[#13131A] to-[#0D0D12] border border-purple-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">{isAr ? 'الوكلاء المُنشأون' : 'Created AI Agents'}</span>
              <Bot className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-white tracking-tight font-mono">
              {agents.length}
            </div>
            <span className="text-[10px] text-purple-300 block">
              {isAr ? 'وكلاء ذكاء اصطناعي نشطون' : 'Active custom agents'}
            </span>
          </div>

          {/* Card 4: Total Revenue & Subs */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-[#13131A] to-[#0D0D12] border border-emerald-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-emerald-300">{isAr ? 'إجمالي الأرباح الشهرية' : 'Total Monthly Revenue'}</span>
              <CreditCard className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-emerald-400 tracking-tight font-mono">
              {totalRevenue.toLocaleString()} EGP
            </div>
            <span className="text-[10px] text-zinc-400 block">
              {activeSubsCount} {isAr ? 'نشط' : 'active'} · {pendingSubsCount} {isAr ? 'معلق' : 'pending'}
            </span>
          </div>
        </div>

        {/* Admin Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('subscriptions')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'subscriptions'
                ? 'bg-gradient-to-r from-violet-600 to-emerald-600 text-white shadow-md'
                : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {isAr ? `طلبات الاشتراك (${subscriptions.length})` : `Subscriptions (${subscriptions.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('agents')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'agents'
                ? 'bg-gradient-to-r from-violet-600 to-emerald-600 text-white shadow-md'
                : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {isAr ? `الوكلاء المُنشأين (${agents.length})` : `AI Agents (${agents.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'messages'
                ? 'bg-gradient-to-r from-violet-600 to-emerald-600 text-white shadow-md'
                : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {isAr ? `رسائل الإدارة والدعم (${supportMsgs.length})` : `Support Messages (${supportMsgs.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'users'
                ? 'bg-gradient-to-r from-violet-600 to-emerald-600 text-white shadow-md'
                : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {isAr ? `المستخدمون المسجلون (${users.length})` : `Users (${users.length})`}
          </button>
        </div>

        {actionNotice && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
              actionNotice.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                : 'bg-red-500/15 border-red-500/30 text-red-200'
            }`}
          >
            {actionNotice.text}
          </div>
        )}

        {/* Tab 1: Subscriptions Management */}
        {activeTab === 'subscriptions' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                {isAr ? 'مراجعة وتفعيل اشتراكات فودافون كاش (250 ج.م)' : 'Vodafone Cash Subscription Approvals'}
              </h2>
              <span className="text-xs text-zinc-400">
                {pendingSubsCount} {isAr ? 'طلب معلق بانتظار المراجعة' : 'pending requests'}
              </span>
            </div>

            <div className="rounded-2xl bg-[#111114] border border-white/[0.08] overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-white/[0.08] text-zinc-400">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'المستخدم' : 'User'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'رقم المحول' : 'Sender Phone'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'المبلغ' : 'Amount'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الإشعار' : 'Receipt'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'التاريخ' : 'Date'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الإجراء' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {subscriptions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                        {isAr ? 'لا توجد اشتراكات مسجلة بعد.' : 'No subscriptions recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    subscriptions.map((s) => (
                      <tr key={s.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 text-white font-medium max-w-[140px] truncate">
                          {s.userEmail || s.userId}
                        </td>
                        <td className="px-4 py-3 text-emerald-400 font-mono">{s.senderPhone}</td>
                        <td className="px-4 py-3 text-zinc-300 font-bold">250 EGP</td>
                        <td className="px-4 py-3">
                          {s.receiptImage ? (
                            <button
                              type="button"
                              onClick={() => setPreviewImage(s.receiptImage || null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 text-[11px] cursor-pointer"
                            >
                              <Eye className="w-3 h-3 text-violet-400" />
                              <span>{isAr ? 'معاينة الإشعار' : 'View'}</span>
                            </button>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                              s.status === 'active'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : s.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-red-500/20 text-red-300 border border-red-500/30'
                            }`}
                          >
                            {s.status === 'active' ? (
                              <>
                                <Check className="w-2.5 h-2.5" />
                                {isAr ? 'نشط' : 'Active'}
                              </>
                            ) : s.status === 'pending' ? (
                              <>
                                <Activity className="w-2.5 h-2.5 animate-pulse" />
                                {isAr ? 'قيد المراجعة' : 'Pending'}
                              </>
                            ) : (
                              <>
                                <X className="w-2.5 h-2.5" />
                                {isAr ? 'مرفوض' : 'Rejected'}
                              </>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-500 whitespace-nowrap font-mono tabular-nums">
                          {typeof s.createdAt === 'number'
                            ? new Date(s.createdAt).toLocaleDateString()
                            : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            {s.status !== 'active' && (
                              <button
                                type="button"
                                disabled={togglingId === s.id}
                                onClick={() => void handleUpdateSubStatus(s, 'active')}
                                className="px-3 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isAr ? 'موافقة وتفعيل (+30 يوم)' : 'Approve & Activate'}
                              </button>
                            )}
                            {s.status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={togglingId === s.id}
                                onClick={() => void handleUpdateSubStatus(s, 'rejected')}
                                className="px-3 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isAr ? 'رفض' : 'Reject'}
                              </button>
                            )}
                            {s.status === 'active' && (
                              <button
                                type="button"
                                disabled={togglingId === s.id}
                                onClick={() => void handleUpdateSubStatus(s, 'revoked')}
                                className="px-3 py-1 rounded-lg bg-zinc-500/15 hover:bg-zinc-500/25 border border-zinc-500/30 text-zinc-300 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isAr ? 'تعطيل' : 'Revoke'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tab 2: Created AI Agents Management */}
        {activeTab === 'agents' && (
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'جميع وكلاء الذكاء الاصطناعي المُنشأين في المنصة' : 'All Created AI Agents'}
            </h2>

            <div className="rounded-2xl bg-[#111114] border border-white/[0.08] overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-white/[0.08] text-zinc-400">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'اسم الوكيل' : 'Agent Name'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'المالك (ID)' : 'Owner ID'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'نبرة الصوت' : 'Tone'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'البحث الحي' : 'Search'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'تاريخ الإنشاء' : 'Created'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الرابط العام' : 'Public Link'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الإجراء' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {agents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                        {isAr ? 'لا توجد وكلاء مُنشأة حتى الآن.' : 'No AI agents created yet.'}
                      </td>
                    </tr>
                  ) : (
                    agents.map((ag) => (
                      <tr key={ag.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 text-white font-bold">{ag.name}</td>
                        <td className="px-4 py-3 text-zinc-400 font-mono text-[11px]">{ag.ownerId}</td>
                        <td className="px-4 py-3 text-zinc-300">{ag.tone}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] ${ag.enableSearch ? 'bg-blue-500/20 text-blue-300' : 'bg-zinc-800 text-zinc-400'}`}>
                            {ag.enableSearch ? 'مفعل' : 'معطل'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-400 whitespace-nowrap font-mono tabular-nums">
                          {typeof ag.createdAt === 'number' ? new Date(ag.createdAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <a
                            href={`/agent/${ag.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-mono text-[11px]"
                          >
                            <span>/agent/{ag.id.slice(0, 8)}...</span>
                          </a>
                        </td>
                        <td className="px-4 py-3">
                          {confirmDeleteAgentId === ag.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteAgent(ag.id)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {isAr ? 'تأكيد الحذف' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAgentId(null)}
                                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 text-[11px] cursor-pointer"
                              >
                                {isAr ? 'إلغاء' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAgentId(ag.id)}
                              className="px-3 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[11px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{isAr ? 'حذف الوكيل' : 'Delete'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tab 3: Support Messages */}
        {activeTab === 'messages' && (
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'رسائل الدعم الفني واستفسارات المستخدمين' : 'Support Messages from Users'}
            </h2>

            <div className="space-y-3">
              {supportMsgs.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-[#111114] border border-white/[0.08] text-zinc-500 text-xs">
                  {isAr ? 'لا توجد رسائل دعم فني مسجلة حتى الآن.' : 'No support messages received yet.'}
                </div>
              ) : (
                supportMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={`p-4 rounded-2xl border transition-all space-y-2 ${
                      m.status === 'resolved'
                        ? 'bg-[#111114]/50 border-white/[0.05] opacity-70'
                        : 'bg-[#13131A] border-violet-500/30 shadow-md'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{m.name}</span>
                        <span className="text-xs text-emerald-400 font-mono">({m.contactInfo})</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] text-zinc-500 font-mono">
                          {new Date(m.createdAt).toLocaleString()}
                        </span>
                        {m.status !== 'resolved' ? (
                          <button
                            type="button"
                            onClick={() => void handleResolveMsg(m.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold cursor-pointer"
                          >
                            {isAr ? 'تم الحل / إغلاق' : 'Mark Resolved'}
                          </button>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-[10px]">
                            {isAr ? 'مغلق' : 'Resolved'}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed bg-black/30 p-3 rounded-xl border border-white/5">
                      {m.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* Tab 4: Registered Users */}
        {activeTab === 'users' && (
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'قائمة المستخدمين المسجلين في المنصة' : 'Registered User Accounts'}
            </h2>

            <div className="rounded-2xl bg-[#111114] border border-white/[0.08] overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-white/[0.08] text-zinc-400">
                  <tr>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الاسم' : 'Name'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'البريد الإلكتروني' : 'Email'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'حالة الاشتراك' : 'Subscription'}</th>
                    <th className="text-start font-medium px-4 py-3">{isAr ? 'الدور' : 'Role'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                        {isAr ? 'لا توجد حسابات مسجلة بعد.' : 'No user profiles loaded.'}
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.uid} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 text-white font-medium">{u.displayName}</td>
                        <td className="px-4 py-3 text-zinc-400">{u.email || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] ${u.isSubscribed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>
                            {u.isSubscribed ? (isAr ? 'مشترك (نشط)' : 'Subscribed') : (isAr ? 'غير مشترك' : 'Free')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-300">{u.role}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Platform Settings & Sanitized Error Logs */}
        <div className="grid lg:grid-cols-12 gap-8 pt-8 border-t border-white/[0.08]">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'الإعدادات الافتراضية للمنصة' : 'Runtime Platform Settings'}
            </h2>

            <div className="space-y-3 bg-[#111114] border border-white/[0.08] rounded-2xl p-5">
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

          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <h2>{isAr ? 'سجل الأخطاء المنقّح' : 'Sanitized Server Error Logs'}</h2>
            </div>

            <div className="rounded-2xl bg-[#111114] border border-white/[0.08] overflow-x-auto">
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
          </div>
        </div>
      </div>

      {/* Receipt Screenshot Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-lg w-full bg-[#13131A] border border-white/20 rounded-2xl p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <span className="text-xs font-semibold text-white">إشعار تحويل فودافون كاش</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto rounded-xl">
              <img
                src={previewImage}
                alt="Vodafone Cash Receipt"
                className="w-full h-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
