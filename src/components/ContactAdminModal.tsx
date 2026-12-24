import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  MessageSquare,
  Phone,
  Send,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { UILanguage } from '../types/nova';

interface ContactAdminModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  lang: UILanguage;
}

const ADMIN_WHATSAPP_NUMBER = '201012121893';

const COOLDOWN_KEY = 'nova_support_last_sent_ms';
const COOLDOWN_MS = 30_000;

export function ContactAdminModal({ open, onClose, user, lang }: ContactAdminModalProps) {
  const isAr = lang === 'ar';
  const [name, setName] = useState(user?.displayName || '');
  const [contactInfo, setContactInfo] = useState(user?.email || '');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanContact = contactInfo.trim();
    const cleanMessage = message.trim();

    if (!cleanName || !cleanContact || !cleanMessage) {
      setErrorMsg(isAr ? 'يرجى ملء جميع الحقول المطلوبة.' : 'Please fill in all fields.');
      return;
    }

    if (cleanContact.length < 3 || cleanContact.length > 160) {
      setErrorMsg(isAr ? 'يرجى إدخال رقم هاتف أو بريد إلكتروني صحيح.' : 'Please enter a valid phone or email.');
      return;
    }

    if (cleanMessage.length < 5) {
      setErrorMsg(isAr ? 'الرسالة قصيرة جداً. يرجى توضيح استفسارك.' : 'Message is too short.');
      return;
    }

    if (cleanMessage.length > 2000) {
      setErrorMsg(isAr ? 'الرسالة طويلة جداً (الحد الأقصى 2000 حرف).' : 'Message exceeds 2000 characters.');
      return;
    }

    const lastSent = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    const remainingMs = COOLDOWN_MS - (Date.now() - lastSent);
    if (remainingMs > 0) {
      const secs = Math.ceil(remainingMs / 1000);
      setErrorMsg(
        isAr
          ? `يرجى الانتظار ${secs} ثانية قبل إرسال رسالة أخرى.`
          : `Please wait ${secs} seconds before sending another message.`
      );
      return;
    }

    setSending(true);
    setErrorMsg('');

    try {
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      await setDoc(doc(db, 'support_messages', msgId), {
        id: msgId,
        userId: user?.uid || 'anonymous',
        name: cleanName.slice(0, 100),
        contactInfo: cleanContact.slice(0, 160),
        message: cleanMessage.slice(0, 2000),
        status: 'unread',
        createdAt: serverTimestamp(),
      });

      localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
      setSentSuccess(true);
      setTimeout(() => {
        setSentSuccess(false);
        setMessage('');
        onClose();
      }, 2000);
    } catch (err) {
      console.error('Failed to send support message:', err);
      setErrorMsg(isAr ? 'تعذر إرسال الرسالة حالياً. حاول عبر الواتساب أدناه.' : 'Failed to send message. Try WhatsApp below.');
    } finally {
      setSending(false);
    }
  };

  const whatsappUrl = `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encodeURIComponent(
    isAr
      ? 'مرحباً إدارة Nova AI، لدي استفسار بخصوص تفعيل صانع الوكلاء والاشتراكات.'
      : 'Hello Nova AI Admin, I have an inquiry regarding subscription and AI Agent Builder.'
  )}`;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto"
    >
      <div className="relative w-full max-w-lg bg-gradient-to-b from-[#13131A] to-[#0D0D12] border border-violet-500/30 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-[0_0_60px_-15px_rgba(139,92,246,0.35)] text-zinc-100 my-auto">
        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="text-center space-y-2 pb-5 border-b border-white/[0.08]">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{isAr ? 'الدعم الفني والتواصل المباشر' : 'Support & Admin Contact'}</span>
          </div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            {isAr ? 'تواصل مع إدارة Nova AI' : 'Contact Nova AI Administration'}
          </h2>
          <p className="text-xs text-zinc-300">
            {isAr
              ? 'نحن هنا لمساعدتك على مدار الساعة في تفعيل اشتراكاتك والرد على استفساراتك.'
              : 'We are available 24/7 to assist with your subscriptions and inquiries.'}
          </p>
        </div>

        <div className="py-5 space-y-5">
          {/* Option 1: Direct WhatsApp */}
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="w-full p-4 rounded-2xl bg-gradient-to-r from-emerald-950/50 via-emerald-900/30 to-zinc-900 border border-emerald-500/40 hover:border-emerald-400 flex items-center justify-between gap-4 transition-all cursor-pointer group shadow-lg"
          >
            <div className="flex items-center gap-3.5">
              <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform">
                <Phone className="w-5 h-5" />
              </span>
              <div>
                <span className="text-xs font-bold text-white block">
                  {isAr ? 'محادثة واتساب الفورية (01012121893)' : 'Instant WhatsApp Support'}
                </span>
                <span className="text-[11px] text-emerald-300">
                  {isAr ? 'أسرع طريقة لتأكيد إيصالات فودافون كاش والتفعيل الفوري' : 'Fastest way to confirm Vodafone Cash transfer'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-3 py-1.5 rounded-xl border border-emerald-500/30">
              {isAr ? 'تواصل الآن' : 'Chat'}
            </span>
          </a>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-white/10" />
            <span className="flex-shrink mx-4 text-[11px] text-zinc-500 font-medium">
              {isAr ? 'أو أرسل رسالة سريعة من هنا' : 'Or send a quick message'}
            </span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          {/* Option 2: In-App Support Message Form */}
          <form onSubmit={handleSendMessage} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                {isAr ? 'الاسم الكريم:' : 'Your Name:'}
              </label>
              <input
                type="text"
                required
                placeholder={isAr ? 'اكتب اسمك هنا...' : 'Your name...'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                {isAr ? 'رقم الهاتف أو البريد الإلكتروني للتواصل:' : 'Phone or Email:'}
              </label>
              <input
                type="text"
                required
                placeholder="010XXXXXXXX or email@example.com"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                {isAr ? 'نص الرسالة أو الاستفسار:' : 'Message / Inquiry:'}
              </label>
              <textarea
                rows={3}
                required
                placeholder={isAr ? 'اكتب رسالتك للإدارة هنا...' : 'Type your message here...'}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl p-3 text-xs text-white placeholder-zinc-500 outline-none resize-none leading-relaxed"
              />
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {sentSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold text-center flex items-center justify-center gap-2">
                <Check className="w-4 h-4" />
                <span>{isAr ? 'تم إرسال رسالتك للإدارة بنجاح!' : 'Message sent successfully!'}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={sending}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-xs shadow-[0_0_20px_-5px_rgba(139,92,246,0.6)] disabled:opacity-50 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? 'جاري الإرسال...' : 'Sending...'}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{isAr ? 'إرسال الرسالة للإدارة' : 'Send Message to Admin'}</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
