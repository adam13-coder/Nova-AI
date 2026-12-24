import { useState, useRef } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  MessageSquare,
  Phone,
  Sparkles,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { activateVodafoneSubscription } from '../lib/firestoreStore';

interface AgentSubscriptionModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  onRequestAuth: () => void;
  onSubscribed: () => void;
  onOpenContactAdmin?: () => void;
  onRefreshStatus?: () => void;
  initialPending?: boolean;
}

const VODAFONE_CASH_NUMBER = '01012121893';
const ALLOWED_RECEIPT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_RECEIPT_BYTES = 5 * 1024 * 1024;
const MAX_COMPRESSED_RECEIPT_CHARS = 900_000;

export function AgentSubscriptionModal({
  open,
  onClose,
  user,
  onRequestAuth,
  onOpenContactAdmin,
  onRefreshStatus,
  initialPending = false,
}: AgentSubscriptionModalProps) {
  const [copied, setCopied] = useState(false);
  const [senderPhone, setSenderPhone] = useState('');
  const [receiptBase64, setReceiptBase64] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successNotice, setSuccessNotice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;
  const showPendingScreen = successNotice || initialPending;

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(VODAFONE_CASH_NUMBER);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback if clipboard API is restricted
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_RECEIPT_TYPES.has(file.type)) {
      setErrorMsg('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP فقط).');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_RAW_RECEIPT_BYTES) {
      setErrorMsg('حجم الصورة كبير جداً. الحد الأقصى المسموح به هو 5 ميجابايت.');
      e.target.value = '';
      return;
    }

    setErrorMsg('');
    setCompressing(true);

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        try {
          // Client-Side Canvas Compression: scale to max 800px, JPEG 0.7 (fallback 0.55 if needed)
          const MAX_WIDTH = 800;
          let width = img.width;
          let height = img.height;

          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas not supported');

          ctx.drawImage(img, 0, 0, width, height);
          let compressed = canvas.toDataURL('image/jpeg', 0.7);
          if (compressed.length > MAX_COMPRESSED_RECEIPT_CHARS) {
            compressed = canvas.toDataURL('image/jpeg', 0.5);
          }
          if (compressed.length > MAX_COMPRESSED_RECEIPT_CHARS) {
            setErrorMsg('تعذر تقليل حجم الصورة بما يكفي. يرجى رفع لقطة شاشة أوضح وأصغر.');
            return;
          }

          setReceiptBase64(compressed);
          setReceiptPreview(compressed);
        } catch {
          setErrorMsg('فشل ضغط الصورة. يرجى تجربة صورة أخرى.');
        } finally {
          setCompressing(false);
        }
      };
      img.onerror = () => {
        setErrorMsg('تعذر قراءة ملف الصورة المحدد.');
        setCompressing(false);
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      setErrorMsg('فشل فتح ملف الصورة.');
      setCompressing(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }

    const cleanPhone = senderPhone.trim().replace(/[^0-9]/g, '');
    if (!/^(010|011|012|015)[0-9]{8}$/.test(cleanPhone)) {
      setErrorMsg('يرجى إدخال رقم هاتف محمول مصري صحيح مكون من 11 رقماً (مثال: 010XXXXXXXX).');
      return;
    }

    if (!receiptBase64) {
      setErrorMsg('يرجى إرفاق صورة إشعار أو رسالة التحويل عبر فودافون كاش.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      await activateVodafoneSubscription({
        userId: user.uid,
        userEmail: user.email || undefined,
        senderPhone: cleanPhone,
        receiptImageBase64: receiptBase64,
      });

      setSuccessNotice(true);
      onRefreshStatus?.();
    } catch (err) {
      console.error('Subscription submission failed:', err);
      const msg = err instanceof Error && !err.message.startsWith('{')
        ? err.message
        : 'حدث خطأ أثناء حفظ الاشتراك. يرجى التحقق من اتصالك والمحاولة مجدداً.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto"
    >
      <div className="relative w-full max-w-xl bg-gradient-to-b from-[#13131A] to-[#0D0D12] border border-violet-500/30 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-[0_0_60px_-15px_rgba(139,92,246,0.35)] text-zinc-100 my-auto">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="text-center space-y-2.5 pb-5 border-b border-white/[0.08]">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-violet-600/20 to-emerald-500/20 border border-violet-500/40 text-violet-300 text-xs font-semibold shadow-inner">
            <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
            <span>خدمة صانع وكلاء الذكاء الاصطناعي التفاعلية</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            اصنع وكيل الذكاء الاصطناعي لمشروعك
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-lg mx-auto">
            أنشئ وكيل ذكاء اصطناعي مخصص لمشروعك أو موقعك الإلكتروني يرد على عملائك تلقائياً على مدار الساعة (24/7)،
            يفهم تفاصيل نشاطك التجاري، ويزيد مبيعاتك ويدعم عملاءك بدون أي تدخل منك.
          </p>
        </div>

        {showPendingScreen ? (
          <div className="py-8 space-y-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center mx-auto text-amber-300">
              <Sparkles className="w-8 h-8 animate-pulse" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h3 className="text-lg font-bold text-white">قيد المراجعة والتحقق</h3>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                تم إرسال إيصال التحويل بنجاح! حسابك قيد المراجعة الآن وسيتم تفعيل صانع الوكلاء فور تأكيد وصول التحويل.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (onRefreshStatus) {
                    onRefreshStatus();
                  } else {
                    window.location.reload();
                  }
                }}
                className="w-full sm:w-auto px-5 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                تحديث الحالة
              </button>

              <a
                href={`https://wa.me/2${VODAFONE_CASH_NUMBER}?text=${encodeURIComponent('مرحباً إدارة Nova AI، قمت بتحويل 250 جنيه مصري عبر فودافون كاش لاشتراك صانع الوكلاء. يرجى تأكيد التفعيل.')}`}
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>دعم واتساب (01012121893)</span>
              </a>

              {onOpenContactAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenContactAdmin();
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>تواصل مع الإدارة</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Subscription Pricing Banner */}
            <div className="my-5 p-4 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-violet-950/30 to-zinc-900 border border-emerald-500/30 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-[11px] font-medium text-emerald-300 block">الباقة الشهرية الكاملة</span>
                <span className="text-base sm:text-lg font-bold text-white">250 جنيه مصري / شهرياً</span>
              </div>
              <div className="text-end">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-semibold border border-amber-500/40">
                  مراجعة يدوية سريعة
                </span>
              </div>
            </div>

            {/* Vodafone Cash Box */}
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#1A1A24] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-violet-400" />
                    رقم فودافون كاش المعتمد للتحويل:
                  </span>
                  <span className="text-[11px] text-zinc-400">Vodafone Cash</span>
                </div>

                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-black/50 border border-white/15">
                  <span className="font-mono text-lg sm:text-xl font-bold text-emerald-400 tracking-wider">
                    {VODAFONE_CASH_NUMBER}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyNumber}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 border border-violet-500/40 text-violet-200 text-xs font-medium transition-all cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>تم النسخ!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ الرقم</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-[11px] text-zinc-400 leading-normal">
                  1. افتح تطبيق فودافون كاش أو اطلب <code className="text-violet-300 font-mono">*9*7*الرقم*250#</code> وحول
                  250 جنيه مصري.
                  <br />
                  2. التقط سكرين شوت لإشعار التحويل وارفعها بالأسفل ليقوم الإداري بمراجعتها وتفعيل حسابك.
                </p>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    رقم الهاتف المُحوّل منه (فودافون كاش):
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      required
                      placeholder="010XXXXXXXX"
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      className="w-full bg-[#1A1A24] border border-white/15 focus:border-violet-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition-colors"
                      dir="ltr"
                    />
                    <Phone className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    صورة إشعار / سكرين شوت التحويل:
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {receiptPreview ? (
                    <div className="relative p-3 rounded-xl bg-[#1A1A24] border border-emerald-500/30 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={receiptPreview}
                          alt="Receipt Preview"
                          className="w-12 h-12 object-cover rounded-lg border border-white/20"
                        />
                        <div>
                          <span className="text-xs font-medium text-emerald-300 block">تم تجهيز صورة الإشعار بنجاح</span>
                          <span className="text-[11px] text-zinc-400">جاهزة للإرسال والمراجعة</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReceiptBase64(null);
                          setReceiptPreview(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="p-1.5 text-zinc-400 hover:text-red-400 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={compressing}
                      className="w-full py-4 px-4 rounded-xl border border-dashed border-violet-500/40 hover:border-violet-400 bg-violet-600/5 hover:bg-violet-600/10 flex flex-col items-center justify-center gap-1.5 text-xs text-zinc-300 transition-colors cursor-pointer"
                    >
                      {compressing ? (
                        <>
                          <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
                          <span>جاري ضغط ومعالجة الصورة...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-5 h-5 text-violet-400" />
                          <span className="font-semibold text-white">اضغط هنا لرفع سكرين شوت التحويل</span>
                          <span className="text-[11px] text-zinc-500">JPG, PNG أو WebP (يتم ضغطها تلقائياً وبسرعة)</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Submit button */}
                {!user ? (
                  <button
                    type="button"
                    onClick={onRequestAuth}
                    className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-violet-600 to-emerald-600 hover:from-blue-500 hover:to-emerald-500 text-white font-bold text-sm shadow-[0_0_25px_-5px_rgba(139,92,246,0.6)] transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4" />
                    <span>سجل الدخول أولاً للمتابعة</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting || compressing}
                    className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-sm shadow-[0_0_25px_-5px_rgba(139,92,246,0.6)] disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري إرسال إيصال التحويل للمراجعة...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-amber-300" />
                        <span>إرسال إيصال التحويل للمراجعة</span>
                      </>
                    )}
                  </button>
                )}
                {onOpenContactAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenContactAdmin();
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-zinc-200 font-medium text-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                    <span>تواصل مع الإدارة للاستفسار</span>
                  </button>
                )}
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
