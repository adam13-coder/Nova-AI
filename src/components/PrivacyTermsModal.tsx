import { FileText, ShieldCheck, X } from 'lucide-react';

interface PrivacyTermsModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyTermsModal({ open, onClose }: PrivacyTermsModalProps) {
  if (!open) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[85vh] flex flex-col bg-gradient-to-b from-[#13131A] to-[#0D0D12] border border-violet-500/30 rounded-2xl sm:rounded-3xl shadow-[0_0_60px_-15px_rgba(139,92,246,0.3)] text-zinc-100 overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">سياسة الخصوصية وشروط الاستخدام</h2>
              <p className="text-[11px] text-zinc-400">منصة Nova AI — آخر تحديث: 2026</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-violet-400" />
              <span>1. حماية البيانات والخصوصية</span>
            </h3>
            <p>
              تلتزم منصة Nova AI بحماية خصوصية بيانات المستخدمين. تُحفظ بيانات الحساب والمحادثات الخاصة والذاكرة الذكية
              ضمن صلاحيات معزولة لكل مستخدم عبر Firebase، ولا يمكن لأي مستخدم آخر الاطلاع عليها. يتم إرسال طلبات
              الذكاء الاصطناعي بشكل آمن عبر الخادم دون كشف أي مفاتيح برمجية في المتصفح.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-white">2. إيصالات الدفع والتواصل مع الإدارة</h3>
            <p>
              صور إيصالات فودافون كاش ورسائل الدعم تُستخدم حصراً لمراجعة وتفعيل الاشتراكات والرد على الاستفسارات، ولا
              يمكن عرضها إلا للإدارة المعتمدة. نحتفظ بحق رفض أي طلب تحويل غير مكتمل أو غير مطابق.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-white">3. شروط اشتراك صانع وكلاء الذكاء الاصطناعي</h3>
            <p>
              تبلغ قيمة الاشتراك الشهري لصانع الوكلاء 250 جنيهاً مصرياً عبر فودافون كاش (01012121893). يُفعّل الحساب
              بعد التحقق اليدوي من الإيصال لمدة 30 يوماً متواصلة. عند انتهاء الـ 30 يوماً يتوقف الوكيل تلقائياً عن
              الرد وتظهر رسالة التجديد، ويعود للعمل فوراً فور موافقة الإدارة على التجديد.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-white">4. الاستخدام المسؤول ومحتوى الوكلاء</h3>
            <p>
              يتحمل صاحب الوكيل مسؤولية المعلومات والأسعار والتعليمات التي يضيفها داخل وكيله العام. يُمنع استخدام
              المنصة في أي محتوى مسيء أو احتيالي أو مخالف للقانون، وتحتفظ إدارة Nova AI بحق إيقاف أو حذف أي وكيل
              ينتهك هذه الشروط.
            </p>
          </section>

          <section className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-zinc-400">
            منصة Nova AI من تطوير وتأسيس المبرمج المصري آدم محمد إبراهيم (Adam Mohamed Ibrahim). للاستفسارات الرسمية
            يمكنك التواصل مع الإدارة في أي وقت عبر زر «تواصل مع الإدارة» أو واتساب 01012121893.
          </section>
        </div>

        <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-white/[0.08] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            فهمت، إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
