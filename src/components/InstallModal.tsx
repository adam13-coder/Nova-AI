import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import type { UILanguage } from '../types/nova';

interface InstallModalProps {
  open: boolean;
  onClose: () => void;
  isIOS: boolean;
  lang: UILanguage;
}

export function InstallModal({ open, onClose, isIOS, lang }: InstallModalProps) {
  if (!open) return null;
  const isAr = lang === 'ar';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-md bg-[#111114] border border-white/10 rounded-2xl p-6 text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {isAr ? 'تثبيت تطبيق NOVA AI' : 'Install NOVA AI'}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              {isAr
                ? 'أضف التطبيق إلى شاشتك الرئيسية ليعمل كتطبيق مستقل.'
                : 'Add NOVA AI to your home screen or desktop for standalone access.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 text-sm text-zinc-300">
          {isIOS ? (
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/8 space-y-2.5">
              <div className="flex items-center gap-2 font-medium text-white">
                <Share className="w-4 h-4 text-violet-400" />
                <span>{isAr ? 'على أجهزة iPhone و iPad (Safari)' : 'On iPhone & iPad (Safari)'}</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-zinc-300 text-xs leading-relaxed">
                <li>{isAr ? 'اضغط على زر المشاركة في شريط Safari.' : 'Tap the Share icon in the Safari toolbar.'}</li>
                <li>{isAr ? 'مرّر للأسفل واختر "إضافة إلى الشاشة الرئيسية".' : 'Scroll down and tap "Add to Home Screen".'}</li>
                <li>{isAr ? 'اضغط "إضافة" ليظهر تطبيق NOVA AI فوراً.' : 'Tap "Add" to launch NOVA AI in standalone mode.'}</li>
              </ol>
            </div>
          ) : (
            <>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/8 space-y-2">
                <div className="flex items-center gap-2 font-medium text-white">
                  <Smartphone className="w-4 h-4 text-violet-400" />
                  <span>{isAr ? 'Android (Chrome / Edge)' : 'Android (Chrome / Edge)'}</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {isAr
                    ? 'افتح قائمة المتصفح (⋮) واختر "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".'
                    : 'Open the browser menu (⋮) and select "Install app" or "Add to Home screen".'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/8 space-y-2">
                <div className="flex items-center gap-2 font-medium text-white">
                  <Monitor className="w-4 h-4 text-blue-400" />
                  <span>{isAr ? 'الحاسوب (Chrome / Edge / Safari)' : 'Desktop (Chrome / Edge / Safari)'}</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {isAr
                    ? 'اضغط على أيقونة التثبيت في شريط العنوان أو افتح القائمة واختر "تثبيت NOVA AI". قد لا يظهر الطلب التلقائي داخل نوافذ المعاينة المدمجة — افتح الرابط في تبويب مستقل عبر HTTPS.'
                    : 'Click the install icon in the browser address bar, or open this app in its own HTTPS tab if viewing inside an embedded preview.'}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{isAr ? 'فهمت' : 'Got it'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
