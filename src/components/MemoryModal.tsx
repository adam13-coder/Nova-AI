import { useState } from 'react';
import { Brain, Cloud, Plus, Sparkles, Trash2, User as UserIcon, X } from 'lucide-react';
import type { UILanguage, UserMemoryItem } from '../types/nova';

interface MemoryModalProps {
  open: boolean;
  onClose: () => void;
  lang: UILanguage;
  items: UserMemoryItem[];
  isSignedIn: boolean;
  onAdd: (text: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

const CATEGORY_META = {
  name: { en: 'Name', ar: 'الاسم', cls: 'text-sky-300 bg-sky-500/12 border-sky-400/25' },
  profile: { en: 'Profile', ar: 'الملف', cls: 'text-indigo-300 bg-indigo-500/12 border-indigo-400/25' },
  preference: { en: 'Preference', ar: 'تفضيل', cls: 'text-purple-300 bg-purple-500/12 border-purple-400/25' },
  fact: { en: 'Memory', ar: 'معلومة', cls: 'text-slate-300 bg-white/[0.06] border-white/10' },
};

export function MemoryModal({
  open,
  onClose,
  lang,
  items,
  isSignedIn,
  onAdd,
  onDelete,
  onClearAll,
}: MemoryModalProps) {
  const [draft, setDraft] = useState('');
  const isAr = lang === 'ar';

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onAdd(clean);
    setDraft('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md nova-fade-in"
      onClick={onClose}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl aurora-glass shadow-[0_24px_80px_-20px_rgba(99,102,241,0.5)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/25 to-purple-500/25 border border-white/10 flex items-center justify-center">
              <Brain className="w-4.5 h-4.5 text-sky-300" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isAr ? 'ذاكرة NOVA الذكية' : 'NOVA Smart Memory'}
              </h2>
              <p className="text-[11px] text-[#6B7280] flex items-center gap-1">
                {isSignedIn && <Cloud className="w-3 h-3 text-sky-400" />}
                <span>
                  {isAr
                    ? isSignedIn
                      ? 'محفوظة محلياً ومتزامنة مع حسابك'
                      : 'محفوظة تلقائياً على هذا الجهاز'
                    : isSignedIn
                      ? 'Saved locally & synced to your profile'
                      : 'Saved automatically on this device'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-2 rounded-xl text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={140}
              placeholder={
                isAr
                  ? 'أضف معلومة ليتذكرها NOVA (مثال: أحب التصميم الحديث)...'
                  : 'Add something for NOVA to remember...'
              }
              className="flex-1 px-3.5 py-2.5 rounded-2xl bg-[#0B0D12]/80 border border-white/[0.08] text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-indigo-400/60"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-sky-500 to-purple-500 hover:from-sky-400 hover:to-purple-400 disabled:opacity-40 text-xs font-semibold text-white transition-all cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ' : 'Save'}</span>
            </button>
          </form>

          {items.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Sparkles className="w-6 h-6 text-indigo-400/70 mx-auto" />
              <p className="text-xs text-[#D1D5DB]">
                {isAr
                  ? 'لا توجد تفاصيل محفوظة بعد.'
                  : 'No memories saved yet.'}
              </p>
              <p className="text-[11px] text-[#6B7280] max-w-xs mx-auto leading-relaxed">
                {isAr
                  ? 'عرّف نفسك في المحادثة (مثلاً: "اسمي آدم") وسيحفظ NOVA التفاصيل تلقائياً لاستخدامها في كل المحادثات القادمة.'
                  : 'Introduce yourself in chat (e.g., "My name is Adam") and NOVA will remember it automatically across future conversations.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.fact;
                return (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-3.5 py-3 rounded-2xl bg-white/[0.03] border border-white/[0.07] hover:border-white/[0.12] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium ${meta.cls}`}
                      >
                        {item.category === 'name' && <UserIcon className="w-2.5 h-2.5" />}
                        {isAr ? meta.ar : meta.en}
                      </span>
                      <p className="text-xs text-[#E5E7EB] leading-relaxed break-words">
                        {item.text}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      aria-label={isAr ? 'حذف المعلومة' : 'Delete memory'}
                      className="p-1.5 rounded-lg text-[#6B7280] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="px-5 py-3 border-t border-white/[0.08] flex items-center justify-between">
            <span className="text-[11px] text-[#6B7280]">
              {isAr ? `${items.length} معلومة محفوظة` : `${items.length} saved memories`}
            </span>
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs text-rose-300/90 hover:text-rose-300 transition-colors cursor-pointer"
            >
              {isAr ? 'مسح الذاكرة' : 'Clear all'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
