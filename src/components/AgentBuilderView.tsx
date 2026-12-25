import { useState, useEffect } from 'react';
import {
  Bot,
  Check,
  Clock,
  Code,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Phone,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getAuthHeader } from '../lib/firebase';
import {
  deleteAIAgent,
  getUserLatestSubscription,
  getUserSubscriptionStatus,
  loadUserAgents,
  saveAIAgent,
} from '../lib/firestoreStore';
import type { AIAgentRecord, SubscriptionRecord, UILanguage } from '../types/nova';
import { AgentSubscriptionModal } from './AgentSubscriptionModal';
import { LiveDemoAgentModal } from './LiveDemoAgentModal';

interface AgentBuilderViewProps {
  lang: UILanguage;
  user: User | null;
  isAdmin?: boolean;
  onRequestAuth: () => void;
  onOpenAgent: (agentId: string) => void;
  onOpenContactAdmin: () => void;
}

const TONE_OPTIONS = [
  { id: 'ودود ومرحب ومساعد', label: 'ودود ومرحب ومساعد (Friendly & Welcoming)' },
  { id: 'احترافي ورسمي', label: 'احترافي ورسمي (Professional & Formal)' },
  { id: 'تسويقي ومقنع للمبيعات', label: 'تسويقي ومقنع للمبيعات (Sales & Marketing)' },
  { id: 'لهجة مصرية عامية دافئة', label: 'لهجة مصرية عامية دافئة (Egyptian Colloquial)' },
];

export function AgentBuilderView({ lang, user, isAdmin = false, onRequestAuth, onOpenAgent, onOpenContactAdmin }: AgentBuilderViewProps) {
  const isAr = lang === 'ar';
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);
  const [expiryDate, setExpiryDate] = useState<Date | undefined>(undefined);
  const [latestSub, setLatestSub] = useState<SubscriptionRecord | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState('');

  // Form states
  const [agentName, setAgentName] = useState('');
  const [description, setDescription] = useState('');
  const [tone, setTone] = useState('ودود ومرحب ومساعد');
  const [enableSearch, setEnableSearch] = useState(false);
  const [systemInstruction, setSystemInstruction] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Active / generated agent for delivery card
  const [activeCreatedAgent, setActiveCreatedAgent] = useState<AIAgentRecord | null>(null);
  const [userAgents, setUserAgents] = useState<AIAgentRecord[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(false);

  // Copy feedback states
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const canAccessBuilder = Boolean(isSubscribed || isAdmin);
  const isPendingReview = !canAccessBuilder && latestSub?.status === 'pending';

  const refreshSubscriptionState = async (autoOpenModal = false) => {
    if (!user) {
      setIsSubscribed(false);
      setLatestSub(null);
      setExpiryDate(undefined);
      return;
    }
    setCheckingStatus(true);
    try {
      const [statusRes, latest] = await Promise.all([
        getUserSubscriptionStatus(user.uid),
        getUserLatestSubscription(user.uid),
      ]);
      setIsSubscribed(statusRes.isSubscribed);
      setExpiryDate(statusRes.expiryDate);
      setLatestSub(latest);
      if (autoOpenModal && !statusRes.isSubscribed && !isAdmin && latest?.status !== 'pending') {
        setSubModalOpen(true);
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  // Check subscription status
  useEffect(() => {
    void refreshSubscriptionState(true);
  }, [user, isAdmin]);

  // Load existing agents
  const refreshAgents = async () => {
    if (!user) return;
    setLoadingAgents(true);
    try {
      const list = await loadUserAgents(user.uid);
      setUserAgents(list);
    } catch (err) {
      console.warn('Failed to load user agents:', err);
    } finally {
      setLoadingAgents(false);
    }
  };

  useEffect(() => {
    if (user && canAccessBuilder) {
      void refreshAgents();
    }
  }, [user, canAccessBuilder]);

  // AI-powered system instruction synthesis
  const handleGenerateInstruction = async () => {
    if (!agentName.trim()) {
      setFormError('يرجى كتابة اسم الوكيل أولاً.');
      return;
    }
    if (!description.trim() || description.length < 15) {
      setFormError('يرجى إدخال تفاصيل واضحة عن النشاط والخدمات (15 حرفاً على الأقل).');
      return;
    }

    setGenerating(true);
    setFormError('');

    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/agents/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          name: agentName.trim(),
          description: description.trim(),
          tone,
          enableSearch,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        systemInstruction?: string;
        error?: string;
      };

      if (!res.ok || !data.systemInstruction) {
        throw new Error(data.error || 'تعذر توليد التعليمات.');
      }

      setSystemInstruction(data.systemInstruction);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'فشل توليد تعليمات الوكيل. يرجى المحاولة ثانية.');
    } finally {
      setGenerating(false);
    }
  };

  // Save Agent to Firestore
  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    if (!agentName.trim()) {
      setFormError('اسم الوكيل مطلوب.');
      return;
    }
    if (!systemInstruction.trim()) {
      setFormError('يرجى توليد أو كتابة تعليمات الوكيل (System Instruction) قبل الحفظ.');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      // Re-verify active subscription & expiry before saving
      let agentExpiresAt: number | undefined;
      if (!isAdmin) {
        const subCheck = await getUserSubscriptionStatus(user.uid);
        if (!subCheck.isSubscribed) {
          setIsSubscribed(false);
          setExpiryDate(subCheck.expiryDate);
          setFormError('يجب عليك تجديد الوكيل ليعمل');
          return;
        }
        agentExpiresAt = subCheck.expiryDate?.getTime();
      } else {
        const adminSub = await getUserSubscriptionStatus(user.uid);
        agentExpiresAt = adminSub.expiryDate?.getTime() || (Date.now() + 30 * 24 * 60 * 60 * 1000);
      }

      const agentId = `ag_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      await saveAIAgent({
        id: agentId,
        ownerId: user.uid,
        name: agentName.trim(),
        description: description.trim(),
        tone,
        enableSearch,
        systemInstruction: systemInstruction.trim(),
        expiresAt: agentExpiresAt,
      });

      const newAgent: AIAgentRecord = {
        id: agentId,
        ownerId: user.uid,
        name: agentName.trim(),
        description: description.trim(),
        tone,
        enableSearch,
        systemInstruction: systemInstruction.trim(),
        createdAt: Date.now(),
        expiresAt: agentExpiresAt,
      };

      setActiveCreatedAgent(newAgent);
      await refreshAgents();

      // Reset form
      setAgentName('');
      setDescription('');
      setSystemInstruction('');
    } catch {
      setFormError('حدث خطأ أثناء حفظ الوكيل. تأكد من صلاحية اشتراكك واتصالك بالإنترنت.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    try {
      await deleteAIAgent(agentId);
      setConfirmDeleteId(null);
      if (activeCreatedAgent?.id === agentId) {
        setActiveCreatedAgent(null);
      }
      setActionNotice('تم حذف الوكيل بنجاح.');
      setTimeout(() => setActionNotice(''), 2500);
      await refreshAgents();
    } catch {
      setActionNotice('تعذر حذف الوكيل. يرجى المحاولة مجدداً.');
    }
  };

  const getAgentUrl = (agentId: string) => `${window.location.origin}/agent/${agentId}`;

  const getAgentEmbedCode = (agentId: string) =>
    `<iframe src="${window.location.origin}/agent/${agentId}?embed=true" width="100%" height="650" style="border:none;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,0.5);" allow="microphone"></iframe>`;

  const handleCopyLink = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyEmbed = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedEmbed(true);
    setTimeout(() => setCopiedEmbed(false), 2000);
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-[calc(100vh-4rem)] bg-[#0B0D12] text-zinc-100 py-8 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Main Title & Value Proposition Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold">
              <Bot className="w-3.5 h-3.5" />
              <span>صانع وكلاء الذكاء الاصطناعي الاحترافي</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              أنشئ وكيل ذكاء اصطناعي لموقعك ومشروعك
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
              أنشئ وكيل ذكاء اصطناعي مخصص لمشروعك أو موقعك الإلكتروني يرد على عملائك تلقائياً على مدار الساعة (24/7)،
              يفهم تفاصيل نشاطك التجاري، ويزيد مبيعاتك ويدعم عملاءك بدون أي تدخل منك.
            </p>
          </div>

          {!canAccessBuilder && !isPendingReview && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSubModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-sm shadow-[0_0_20px_-5px_rgba(139,92,246,0.6)] shrink-0 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>تفعيل الاشتراك (250 ج.م)</span>
              </button>
              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-white/[0.06] hover:bg-emerald-500/15 border border-white/15 hover:border-emerald-400/40 text-xs font-semibold text-zinc-100 hover:text-emerald-200 transition-all cursor-pointer"
              >
                <span>جرّب مثال حي للوكيل (مجاناً)</span>
              </button>
            </div>
          )}
        </div>

        {/* Pending Review Gate (strictly locks builder until Admin approves) */}
        {isPendingReview && (
          <div className="p-6 sm:p-8 rounded-2xl sm:rounded-3xl bg-gradient-to-br from-amber-950/35 via-[#13131A] to-[#0D0D12] border border-amber-500/40 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center mx-auto text-amber-300">
              <Clock className="w-8 h-8 animate-pulse" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">طلب الاشتراك قيد المراجعة</h2>
            <p className="text-sm text-zinc-300 max-w-lg mx-auto leading-relaxed">
              تم إرسال إيصال التحويل بنجاح! حسابك قيد المراجعة الآن وسيتم تفعيل صانع الوكلاء فور تأكيد وصول التحويل.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={checkingStatus}
                onClick={() => void refreshSubscriptionState(false)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                <span>تحديث الحالة</span>
              </button>

              <a
                href={`https://wa.me/201012121893?text=${encodeURIComponent('مرحباً إدارة Nova AI، قمت بإرسال إيصال تحويل فودافون كاش (250 ج.م) وأرغب في تأكيد تفعيل صانع الوكلاء.')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>دعم واتساب (01012121893)</span>
              </a>

              <button
                type="button"
                onClick={onOpenContactAdmin}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-colors cursor-pointer"
              >
                <span>تواصل مع الإدارة</span>
              </button>
            </div>
          </div>
        )}

        {/* Subscription Gate Overlay if not subscribed and not pending */}
        {isSubscribed === false && !canAccessBuilder && !isPendingReview && (
          <div className="p-6 sm:p-8 rounded-2xl sm:rounded-3xl bg-gradient-to-br from-violet-950/40 via-[#13131A] to-[#0D0D12] border border-violet-500/30 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center mx-auto text-violet-300">
              <Bot className="w-7 h-7" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              {expiryDate && expiryDate.getTime() < Date.now()
                ? 'يجب عليك تجديد الوكيل ليعمل'
                : 'الاشتراك مطلوب للوصول لصانع الوكلاء'}
            </h2>
            <p className="text-sm text-zinc-300 max-w-lg mx-auto leading-relaxed">
              اشترك الآن بـ 250 جنيه مصري شهرياً عبر فودافون كاش لإنشاء ونشر وكلاء ذكاء اصطناعي غير محدودين مع رابط عام
              وكود تضمين فوري لموقعك.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setSubModalOpen(true)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-sm shadow-[0_0_30px_-5px_rgba(139,92,246,0.7)] transition-all cursor-pointer"
              >
                <Zap className="w-4 h-4 text-amber-300" />
                <span>
                  {expiryDate && expiryDate.getTime() < Date.now()
                    ? 'تجديد الاشتراك الآن (250 جنيه / شهرياً)'
                    : 'تفعيل الاشتراك عبر فودافون كاش (01012121893)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 font-semibold text-xs transition-colors cursor-pointer"
              >
                <span>جرّب مثال حي للوكيل (مجاناً)</span>
              </button>

              <button
                type="button"
                onClick={onOpenContactAdmin}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-colors cursor-pointer"
              >
                <span>تواصل مع الإدارة للدعم والاستفسار</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Created Delivery Card */}
        {activeCreatedAgent && (
          <div className="p-6 rounded-2xl sm:rounded-3xl bg-gradient-to-b from-[#161622] to-[#101018] border border-emerald-500/40 shadow-[0_0_40px_-10px_rgba(16,185,129,0.25)] space-y-5 animate-in fade-in slide-in-from-top-4 duration-300">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                  <Check className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-white">
                    تم إنشاء ونشر الوكيل &quot;{activeCreatedAgent.name}&quot; بنجاح!
                  </h3>
                  <span className="text-xs text-emerald-400">الوكيل جاهز للاستخدام والتضمين المباشر</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenAgent(activeCreatedAgent.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>جرّب وتحدث مع الوكيل الآن</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Sharable link */}
              <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-2 md:col-span-2">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-emerald-400" />
                  رابط الوكيل العام (جاهز للنشر في البايو أو مشاركته مع عملائك وأصدقائك):
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getAgentUrl(activeCreatedAgent.id)}
                    className="flex-1 bg-[#1A1A24] border border-white/15 rounded-lg px-3 py-2 text-xs text-zinc-300 font-mono select-all outline-none"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyLink(getAgentUrl(activeCreatedAgent.id))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/40 text-emerald-200 text-xs font-medium transition-colors cursor-pointer shrink-0"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'تم النسخ!' : 'نسخ الرابط العام'}</span>
                  </button>
                </div>
              </div>

              {/* Responsive Iframe Embed Code */}
              <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-2">
                <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Code className="w-3.5 h-3.5 text-violet-400" />
                  كود التضمين في موقعك الإلكتروني (Responsive &lt;iframe&gt;):
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getAgentEmbedCode(activeCreatedAgent.id)}
                    className="flex-1 bg-[#1A1A24] border border-white/15 rounded-lg px-3 py-2 text-xs text-zinc-300 font-mono select-all outline-none"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyEmbed(getAgentEmbedCode(activeCreatedAgent.id))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 border border-violet-500/40 text-violet-200 text-xs font-medium transition-colors cursor-pointer shrink-0"
                  >
                    {copiedEmbed ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedEmbed ? 'تم النسخ!' : 'نسخ الكود'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Builder Form (Only active when subscribed or admin) */}
        {canAccessBuilder && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Form Column (2 spans) */}
            <form onSubmit={handleSaveAgent} className="lg:col-span-2 space-y-6">
              <div className="p-6 rounded-2xl bg-[#13131A] border border-white/10 space-y-5">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  <span>بيانات وتهيئة الوكيل</span>
                </h2>

                {/* Agent Name */}
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    اسم الوكيل أو النشاط التجاري:
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: خدمة عملاء متجر أزياء نور / وكيل شركة التقنية"
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition-colors"
                  />
                </div>

                {/* Tone of voice */}
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    نبرة الصوت وأسلوب الحديث:
                  </label>
                  <select
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl px-4 py-2.5 text-sm text-white outline-none transition-colors"
                  >
                    {TONE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#1A1A24] text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Business Details & Knowledge */}
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    تفاصيل النشاط التجاري والخدمات والأسعار والأسئلة الشائعة:
                  </label>
                  <textarea
                    rows={5}
                    required
                    placeholder="اكتب هنا كل ما ترغب أن يعرفه الوكيل عن مشروعك: المنتجات، الأسعار، أوقات العمل، طرق الدفع، رقم الواتساب، سياسة الاسترجاع، وكيف يساعد العملاء..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl p-4 text-sm text-white placeholder-zinc-500 outline-none transition-colors resize-none leading-relaxed"
                  />
                </div>

                {/* Search Grounding Toggle */}
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/40 border border-white/10">
                  <div className="flex items-center gap-2.5">
                    <Search className="w-4 h-4 text-blue-400" />
                    <div>
                      <span className="text-xs font-semibold text-white block">تفعيل البحث المباشر عبر Google</span>
                      <span className="text-[11px] text-zinc-400">
                        لتمكين الوكيل من إحضار أسعار صرف ومعلومات حية من الويب
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enableSearch}
                    onChange={(e) => setEnableSearch(e.target.checked)}
                    className="w-4 h-4 accent-violet-500 cursor-pointer"
                  />
                </div>

                {/* AI Synthesis Button */}
                <button
                  type="button"
                  onClick={handleGenerateInstruction}
                  disabled={generating}
                  className="w-full py-3 px-4 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري صياغة تعليمات الوكيل بالذكاء الاصطناعي...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>توليد تعليمات الوكيل (System Instruction) تلقائياً</span>
                    </>
                  )}
                </button>

                {/* System Instruction Area */}
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5 flex items-center justify-between">
                    <span>تعليمات النظام (System Instruction):</span>
                    <span className="text-[11px] text-zinc-500">قابلة للتعديل والتحسين</span>
                  </label>
                  <textarea
                    rows={6}
                    required
                    placeholder="سيتم كتابة تعليمات الوكيل هنا بالذكاء الاصطناعي، ويمكنك تعديلها بحرية..."
                    value={systemInstruction}
                    onChange={(e) => setSystemInstruction(e.target.value)}
                    className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl p-4 text-xs font-mono text-zinc-200 placeholder-zinc-500 outline-none transition-colors resize-none leading-relaxed"
                  />
                </div>

                {formError && (
                  <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs">
                    {formError}
                  </div>
                )}

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-sm shadow-[0_0_25px_-5px_rgba(139,92,246,0.6)] disabled:opacity-50 transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري حفظ ونشر الوكيل...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>حفظ ونشر الوكيل الذكي الآن</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Sidebar Column: Previously created agents */}
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-[#13131A] border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Bot className="w-4 h-4 text-emerald-400" />
                    <span>وكلاؤك النشطون ({userAgents.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => void refreshAgents()}
                    className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                    title="تحديث القائمة"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingAgents ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {actionNotice && (
                  <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-200 text-xs text-center">
                    {actionNotice}
                  </div>
                )}

                {loadingAgents ? (
                  <div className="py-8 text-center text-zinc-500 text-xs">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-violet-400 mb-2" />
                    <span>جاري تحميل وكلائك...</span>
                  </div>
                ) : userAgents.length === 0 ? (
                  <div className="py-8 text-center text-zinc-500 text-xs">
                    <Bot className="w-8 h-8 text-zinc-600 mx-auto mb-2 opacity-50" />
                    <span>لم تنشئ أي وكيل بعد. املأ النموذج لإنشاء وكيلك الأول!</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {userAgents.map((ag) => {
                      const isAgentExpired = typeof ag.expiresAt === 'number' && Date.now() > ag.expiresAt;
                      return (
                      <div
                        key={ag.id}
                        className={`p-3.5 rounded-xl bg-black/40 border transition-all space-y-2.5 ${
                          isAgentExpired ? 'border-amber-500/40' : 'border-white/10 hover:border-violet-500/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate max-w-[150px]">{ag.name}</span>
                          {confirmDeleteId === ag.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteAgent(ag.id)}
                                className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-semibold cursor-pointer"
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-zinc-300 text-[10px] cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(ag.id)}
                              className="p-1 text-zinc-500 hover:text-red-400 rounded transition-colors cursor-pointer"
                              title="حذف الوكيل"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 line-clamp-2">{ag.description}</p>

                        {isAgentExpired ? (
                          <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-center space-y-2">
                            <p className="text-xs font-bold text-amber-200">يجب عليك تجديد الوكيل ليعمل</p>
                            <button
                              type="button"
                              onClick={() => setSubModalOpen(true)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white text-[11px] font-bold transition-all cursor-pointer"
                            >
                              تجديد الاشتراك الآن (250 جنيه / شهرياً)
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 pt-1 border-t border-white/5">
                            <button
                              type="button"
                              onClick={() => onOpenAgent(ag.id)}
                              className="flex-1 py-1 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-medium transition-colors cursor-pointer text-center"
                            >
                              محادثة الوكيل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyLink(getAgentUrl(ag.id))}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 text-[11px] transition-colors cursor-pointer"
                              title="نسخ الرابط العام"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyEmbed(getAgentEmbedCode(ag.id))}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 text-[11px] transition-colors cursor-pointer"
                              title="نسخ كود الـ iframe"
                            >
                              <Code className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Subscription Modal */}
      <AgentSubscriptionModal
        open={subModalOpen}
        onClose={() => setSubModalOpen(false)}
        user={user}
        onRequestAuth={onRequestAuth}
        onOpenContactAdmin={onOpenContactAdmin}
        initialPending={isPendingReview}
        onRefreshStatus={() => void refreshSubscriptionState(false)}
        onSubscribed={() => {
          setIsSubscribed(true);
          void refreshAgents();
        }}
      />
      <LiveDemoAgentModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        onStartBuilder={() => setSubModalOpen(true)}
      />
    </div>
  );
}
