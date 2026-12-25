import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Lock,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getAIAgentById } from '../lib/firestoreStore';
import type { AIAgentRecord, UILanguage } from '../types/nova';
import { AgentSubscriptionModal } from './AgentSubscriptionModal';
import { BrandMark } from './BrandMark';

interface PublicAgentViewProps {
  agentId: string;
  lang: UILanguage;
  isEmbed?: boolean;
  user?: User | null;
  onRequestAuth?: () => void;
  onBackToApp?: () => void;
}

interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: Array<{ title: string; url: string }>;
  timestamp: number;
}

export function PublicAgentView({
  agentId,
  lang,
  isEmbed = false,
  user = null,
  onRequestAuth,
  onBackToApp,
}: PublicAgentViewProps) {
  const isAr = lang === 'ar';
  const [agent, setAgent] = useState<AIAgentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [serverExpired, setServerExpired] = useState(false);
  const [renewModalOpen, setRenewModalOpen] = useState(false);

  const isExpired = serverExpired || (typeof agent?.expiresAt === 'number' && Date.now() > agent.expiresAt);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Load Agent metadata from Firestore
  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const found = await getAIAgentById(agentId);
        if (!active) return;
        if (!found) {
          setNotFound(true);
        } else {
          setAgent(found);
          if (typeof found.expiresAt === 'number' && Date.now() > found.expiresAt) {
            setMessages([]);
          } else {
            // Initial greeting message from agent
            setMessages([
              {
                id: 'init',
                role: 'assistant',
                content: `مرحباً بك! أنا الوكيل الذكي لـ "${found.name}". كيف يمكنني مساعدتك اليوم؟`,
                timestamp: Date.now(),
              },
            ]);
          }
        }
      } catch (err) {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [agentId]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = input.trim();
    if (!text || isSending || !agent) return;
    if (isExpired) {
      setRenewModalOpen(true);
      return;
    }

    const userMsg: AgentMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const payloadMessages = nextHistory.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch('/api/agents/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: agent.id,
          systemInstruction: agent.systemInstruction,
          enableSearch: agent.enableSearch,
          messages: payloadMessages,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        sources?: Array<{ title: string; url: string }>;
        error?: string;
        expired?: boolean;
      };

      if (res.status === 403 && data.expired) {
        setServerExpired(true);
        throw new Error('يجب عليك تجديد الوكيل ليعمل');
      }

      if (!res.ok || !data.text) {
        throw new Error(data.error || 'عذراً، حدث خطأ أثناء معالجة رد الوكيل.');
      }

      const assistantMsg: AgentMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: data.text,
        sources: data.sources,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errorMsg: AgentMessage = {
        id: `msg_${Date.now()}_err`,
        role: 'assistant',
        content: err instanceof Error ? err.message : 'تعذر الاتصال بالوكيل حالياً، يرجى المحاولة ثانية.',
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const handleSpeak = (msgId: string, text: string) => {
    if (speakingId === msgId) {
      window.speechSynthesis?.cancel();
      setSpeakingId(null);
      return;
    }

    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
    utterance.rate = 1.0;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);

    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0D12] text-zinc-100 flex flex-col items-center justify-center p-4">
        <Loader2 className="w-8 h-8 text-violet-400 animate-spin mb-3" />
        <span className="text-xs text-zinc-400">جاري تحميل وكيل الذكاء الاصطناعي...</span>
      </div>
    );
  }

  if (notFound || !agent) {
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="min-h-[100dvh] bg-[#0B0D12] text-zinc-100 flex flex-col items-center justify-center p-6 text-center space-y-4"
      >
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
          <Bot className="w-8 h-8" />
        </div>
        <h1 className="text-xl font-bold text-white">الوكيل غير موجود أو تم حذفه</h1>
        <p className="text-xs text-zinc-400 max-w-sm">
          تأكد من صحة الرابط أو قم بالتواصل مع صاحب المشروع للحصول على الرابط المحدث.
        </p>
        {onBackToApp && (
          <button
            type="button"
            onClick={onBackToApp}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white transition-colors cursor-pointer"
          >
            العودة لمنصة Nova AI
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`bg-[#0B0D12] text-zinc-100 flex flex-col ${
        isEmbed ? 'h-[100dvh] w-full overflow-hidden' : 'min-h-[100dvh]'
      }`}
    >
      {/* Top Header */}
      <header className="shrink-0 h-16 border-b border-white/[0.08] bg-[#0E1017]/90 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-3 min-w-0">
          {!isEmbed && onBackToApp && (
            <button
              type="button"
              onClick={onBackToApp}
              className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="العودة للمنصة"
            >
              {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            </button>
          )}

          <div className="relative">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-700 flex items-center justify-center text-white shadow-md">
              <Bot className="w-5 h-5" />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#0E1017]" />
          </div>

          <div className="min-w-0">
            <h1 className="text-sm font-bold text-white truncate">{agent.name}</h1>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              <span className="text-emerald-400 font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                متصل 24/7
              </span>
              <span>•</span>
              <span className="truncate max-w-[160px] sm:max-w-xs">{agent.tone}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isEmbed && (
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedLink ? 'تم النسخ!' : 'مشاركة الرابط'}</span>
            </button>
          )}

          <div className="flex items-center gap-1 text-[10px] text-zinc-500 bg-white/[0.04] px-2.5 py-1 rounded-full border border-white/5">
            <BrandMark className="w-3 h-3 opacity-60" />
            <span>Nova AI</span>
          </div>
        </div>
      </header>

      {/* Chat Messages Body */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 max-w-4xl w-full mx-auto"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex items-start gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {m.role === 'assistant' && (
              <div className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0 mt-0.5">
                <Bot className="w-4 h-4" />
              </div>
            )}

            <div
              translate="no"
              className={`notranslate max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-gradient-to-r from-blue-600 via-violet-600 to-violet-500 text-white rounded-br-none shadow-md'
                  : 'bg-[#151722] border border-white/10 text-zinc-200 rounded-bl-none shadow-sm'
              }`}
            >
              <div translate="no" className="notranslate whitespace-pre-wrap">{m.content}</div>

              {/* Grounding web sources */}
              {m.sources && m.sources.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-white/10 space-y-1">
                  <span className="text-[10px] text-zinc-400 block font-semibold flex items-center gap-1">
                    <Globe className="w-3 h-3 text-blue-400" />
                    المصادر المعتمدة:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {m.sources.map((s, idx) => (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/40 hover:bg-black/60 border border-white/10 text-[10px] text-blue-300 transition-colors"
                      >
                        <span className="truncate max-w-[120px]">{s.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Audio speech button */}
              {m.role === 'assistant' && (
                <div className="mt-2 pt-1 flex items-center justify-between text-[10px] text-zinc-500 border-t border-white/5">
                  <span>{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  <button
                    type="button"
                    onClick={() => handleSpeak(m.id, m.content)}
                    className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                    title={speakingId === m.id ? 'إيقاف الصوت' : 'قراءة الرد صوتياً'}
                  >
                    {speakingId === m.id ? (
                      <VolumeX className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}

        {isSending && (
          <div className="flex items-start gap-3 justify-start">
            <div className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0 mt-0.5">
              <Bot className="w-4 h-4" />
            </div>
            <div className="rounded-2xl rounded-bl-none px-4 py-3 bg-[#151722] border border-white/10 text-zinc-400 text-xs flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
              <span>الوكيل يكتب الرد الآن...</span>
            </div>
          </div>
        )}
      </div>

      {/* Floating Input Bar or 30-Day Expiration Lock */}
      {isExpired ? (
        <div className="shrink-0 p-4 sm:p-6 bg-[#0E1017]/95 border-t border-amber-500/30 backdrop-blur-xl">
          <div className="max-w-lg mx-auto p-5 rounded-2xl bg-gradient-to-br from-amber-950/40 via-[#13131A] to-[#0D0D12] border border-amber-500/40 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center mx-auto text-amber-300">
              <Lock className="w-6 h-6" />
            </div>
            <p className="text-base sm:text-lg font-bold text-white">
              يجب عليك تجديد الوكيل ليعمل
            </p>
            <button
              type="button"
              onClick={() => setRenewModalOpen(true)}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-sm shadow-[0_0_25px_-5px_rgba(139,92,246,0.6)] transition-all cursor-pointer"
            >
              تجديد الاشتراك الآن (250 جنيه / شهرياً)
            </button>
          </div>
        </div>
      ) : (
        <div className="shrink-0 p-3 sm:p-4 bg-[#0E1017]/90 border-t border-white/[0.08] backdrop-blur-xl">
          <form onSubmit={handleSend} className="max-w-4xl mx-auto flex items-center gap-2">
            <input
              type="text"
              required
              translate="no"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={`اكتب رسالتك لـ ${agent.name}...`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isSending}
              className="notranslate flex-1 bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl px-4 py-3 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none transition-colors"
            />
            <button
              type="submit"
              disabled={isSending || !input.trim()}
              className="p-3 rounded-xl bg-gradient-to-r from-blue-600 via-violet-600 to-violet-500 hover:from-blue-500 hover:to-violet-400 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer shadow-md shrink-0"
              aria-label="إرسال"
            >
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      )}

      <div className="shrink-0 px-4 py-2.5 bg-[#090B10] border-t border-white/[0.06] flex items-center justify-center">
        <a
          href="/agent-builder"
          target={isEmbed ? '_blank' : undefined}
          rel={isEmbed ? 'noreferrer' : undefined}
          onClick={(e) => {
            if (!isEmbed && onBackToApp) {
              e.preventDefault();
              window.location.href = '/agent-builder';
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-violet-600/20 border border-white/10 hover:border-violet-400/40 text-[11px] font-semibold text-zinc-300 hover:text-white transition-all cursor-pointer"
        >
          <span>⚡ مدعوم بواسطة Nova AI — اصنع وكيلك الخاص الآن</span>
        </a>
      </div>

      <AgentSubscriptionModal
        open={renewModalOpen}
        onClose={() => setRenewModalOpen(false)}
        user={user}
        onRequestAuth={onRequestAuth || (() => undefined)}
        onSubscribed={() => {
          setServerExpired(false);
          setRenewModalOpen(false);
          window.location.reload();
        }}
      />
    </div>
  );
}
