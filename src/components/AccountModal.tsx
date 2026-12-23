import { useState } from 'react';
import { Globe, LogOut, Trash2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { updateUserProfilePrefs } from '../lib/firestoreStore';
import { clearStudioImageCache } from '../lib/imageCache';
import { logoutUser } from '../lib/firebase';
import type { UILanguage } from '../types/nova';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  user: User;
  isAdmin: boolean;
  lang: UILanguage;
  onLangChange: (lang: UILanguage) => void;
  onCacheCleared: () => void;
}

export function AccountModal({
  open,
  onClose,
  user,
  isAdmin,
  lang,
  onLangChange,
  onCacheCleared,
}: AccountModalProps) {
  const [displayName, setDisplayName] = useState(user.displayName || user.email?.split('@')[0] || '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const isAr = lang === 'ar';

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setNotice('');
    try {
      await updateUserProfilePrefs(user.uid, { displayName: displayName || undefined, preferredLanguage: lang });
      setNotice(isAr ? 'تم حفظ الإعدادات بنجاح.' : 'Preferences saved.');
    } catch {
      setNotice(isAr ? 'تعذّر حفظ التعديلات. تحقق من الاتصال.' : 'Unable to save preferences right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearImages = async () => {
    await clearStudioImageCache();
    onCacheCleared();
    setNotice(isAr ? 'تم مسح الصور المحفوظة محلياً.' : 'Local studio image cache cleared.');
  };

  const handleSignOut = async () => {
    await logoutUser();
    onClose();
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
        className="w-full max-w-md bg-[#111114] border border-white/10 rounded-2xl p-6 text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-6">
          <div className="flex items-center gap-3">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-white/10"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-sm font-semibold text-violet-300">
                {(user.displayName || user.email || 'N')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-semibold text-white truncate">{user.displayName || 'NOVA Member'}</div>
              <div className="text-xs text-zinc-400 truncate">
                {user.email}
                {isAdmin && <span> · Admin</span>}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              {isAr ? 'الاسم المعروض' : 'Display Name'}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090b] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 mb-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>{isAr ? 'لغة الواجهة' : 'Interface Language'}</span>
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#09090b] border border-white/10 rounded-lg">
              <button
                type="button"
                onClick={() => onLangChange('en')}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  lang === 'en' ? 'bg-white/12 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                English (LTR)
              </button>
              <button
                type="button"
                onClick={() => onLangChange('ar')}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  lang === 'ar' ? 'bg-white/12 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                العربية (RTL)
              </button>
            </div>
          </div>

          {notice && (
            <div className="text-xs text-violet-300 bg-violet-500/10 border border-violet-500/20 rounded-lg px-3 py-2">
              {notice}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition-colors disabled:opacity-50"
            >
              {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : isAr ? 'حفظ التغييرات' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={handleClearImages}
              className="inline-flex items-center gap-1.5 py-2.5 px-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-300 transition-colors"
              title={isAr ? 'مسح ذاكرة الصور المحلية' : 'Clear local image cache'}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'مسح الكاش' : 'Clear Cache'}</span>
            </button>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-white/8 flex justify-between items-center">
          <span className="text-xs text-zinc-500">NOVA AI · Adam Mohamed Ibrahim</span>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-red-400 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
