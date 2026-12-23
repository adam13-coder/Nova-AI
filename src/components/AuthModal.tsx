import { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import type { UILanguage } from '../types/nova';
import { BrandMark } from './BrandMark';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  lang: UILanguage;
  onSignedIn: () => void;
}

export function AuthModal({ open, onClose, lang, onSignedIn }: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const isAr = lang === 'ar';

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
      onSignedIn();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sign-in.';
      if (msg.includes('popup-closed-by-user')) {
        setError(isAr ? 'تم إغلاق نافذة تسجيل الدخول قبل الإكمال.' : 'Sign-in window was closed before completing.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-sm bg-[#111114] border border-white/10 rounded-2xl p-6 text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <BrandMark className="w-6 h-6" />
            <span className="font-semibold text-white tracking-tight">NOVA AI</span>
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

        <h2 className="text-xl font-semibold text-white">
          {isAr ? 'تسجيل الدخول إلى حسابك' : 'Sign in to NOVA AI'}
        </h2>
        <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">
          {isAr
            ? 'احفظ سجل محادثاتك وسجل تعديلات الصور بشكل خاص وآمن عبر Firebase.'
            : 'Sync your private conversation history and Image Studio logs securely with Firebase.'}
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="mt-6 w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-medium text-sm transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          <span>
            {loading
              ? isAr ? 'جارٍ تسجيل الدخول...' : 'Signing in...'
              : isAr ? 'المتابعة باستخدام Google' : 'Continue with Google'}
          </span>
        </button>

        <div className="mt-5 pt-4 border-t border-white/8 flex items-start gap-2.5 text-xs text-zinc-500 leading-relaxed">
          <ShieldCheck className="w-4 h-4 shrink-0 text-zinc-400 mt-0.5" />
          <p>
            {isAr
              ? 'تسجيل الدخول عبر Google مفعّل مباشرة بدون تخزين أي كلمات مرور. يمكنك أيضاً تفعيل البريد الإلكتروني وكلمة المرور من وحدة تحكم Firebase.'
              : 'Verified Google Sign-In is active out of the box with zero plaintext passwords stored. Email/Password login can be enabled in Firebase Console if needed.'}
          </p>
        </div>
      </div>
    </div>
  );
}
