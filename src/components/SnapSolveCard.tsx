import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Lightbulb,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { SnapSolveResult, UILanguage } from '../types/nova';
import { hasArabicText } from '../lib/i18n';

interface SnapSolveCardProps {
  data: SnapSolveResult;
  lang: UILanguage;
  onRetakeRequest?: () => void;
}

export function SnapSolveCard({ data, lang, onRetakeRequest }: SnapSolveCardProps) {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<'instant' | 'steps'>('instant');
  const [showExtracted, setShowExtracted] = useState(false);
  const [copied, setCopied] = useState(false);

  const isRetake = data.status === 'retake_needed';

  const handleCopyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(data.instant_answer);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="my-3 rounded-3xl aurora-glass border border-white/[0.12] overflow-hidden shadow-[0_16px_50px_-15px_rgba(56,189,248,0.2)] nova-fade-in"
    >
      {/* Card Header */}
      <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-sky-500/15 via-indigo-500/10 to-purple-500/15 border-b border-white/[0.08] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center text-white shrink-0 shadow-md">
            <Camera className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                {data.detected_question_label || (isAr ? 'تمرين دراسي' : 'Study Problem')}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-400/20 text-sky-200 border border-sky-400/30">
                <Sparkles className="w-2.5 h-2.5" />
                <span>Snap-to-Solve</span>
              </span>
            </div>
            <p className="text-[11px] text-[#9CA3AF] truncate">
              {isAr ? 'تم التحليل والحل بواسطة NOVA AI' : 'Analyzed & solved by NOVA AI'}
            </p>
          </div>
        </div>

        {data.imagePreviewUrl && (
          <img
            src={data.imagePreviewUrl}
            alt="Question Crop"
            className="w-10 h-10 object-cover rounded-xl border border-white/20 shrink-0 bg-black/40"
          />
        )}
      </div>

      {/* Retake Needed Warning Banner */}
      {isRetake ? (
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-xs sm:text-sm font-bold text-amber-100">
                {isAr ? 'الصورة غير واضحة أو مقصوصة' : 'Image requires retake'}
              </h4>
              <p className="text-xs text-amber-200/90 leading-relaxed">
                {data.retake_message ||
                  (isAr
                    ? 'قرب أكتر على السؤال وتأكد من وضوح الإضاءة وحروف المسألة.'
                    : 'Please frame closer to the exercise with clear lighting and legible text.')}
              </p>
            </div>
          </div>

          {onRetakeRequest && (
            <button
              type="button"
              onClick={onRetakeRequest}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500 hover:from-sky-400 hover:to-purple-400 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-sky-500/25 flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Camera className="w-4 h-4" />
              <span>{isAr ? 'إعادة التصوير عن قرب' : 'Retake photo closer'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Prominent Instant Final Answer Section ("الحل النهائي فوراً") */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-white/[0.07] to-white/[0.02] border border-sky-400/30 shadow-[0_0_24px_-8px_rgba(56,189,248,0.35)] relative group">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>{isAr ? 'الحل النهائي فوراً' : 'Instant Final Answer'}</span>
              </span>

              <button
                type="button"
                onClick={handleCopyAnswer}
                aria-label={isAr ? 'نسخ الإجابة' : 'Copy answer'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[#D1D5DB] hover:text-white text-[11px] transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300">{isAr ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{isAr ? 'نسخ' : 'Copy'}</span>
                  </>
                )}
              </button>
            </div>

            <div
              dir={hasArabicText(data.instant_answer) ? 'rtl' : 'ltr'}
              className="text-base sm:text-lg font-bold text-white tracking-wide leading-relaxed selection:bg-sky-500/30"
            >
              {data.instant_answer}
            </div>
          </div>

          {/* Instant Dual-Mode Toggle Buttons */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-black/40 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setActiveTab('instant')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'instant'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-md'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{isAr ? 'الحل النهائي فوراً' : 'Final Answer'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('steps')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'steps'
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAr ? 'اشرحلي خطوة بخطوة' : 'Step-by-Step'}</span>
            </button>
          </div>

          {/* Tab 2 Content: Step-by-Step Detailed Pedagogical Breakdown */}
          {activeTab === 'steps' && (
            <div className="space-y-2.5 pt-1 nova-fade-in">
              <h5 className="text-xs font-bold text-[#E5E7EB] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>{isAr ? 'خطوات الحل بالتفصيل:' : 'Step-by-step explanation:'}</span>
              </h5>

              <ol className="space-y-2 text-xs sm:text-sm text-[#D1D5DB] leading-relaxed">
                {data.step_by_step.map((step, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 p-3 rounded-xl bg-white/[0.04] border border-white/[0.06]"
                  >
                    <span className="w-5 h-5 rounded-full bg-indigo-500/30 text-indigo-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="flex-1" dir={hasArabicText(step) ? 'rtl' : 'ltr'}>
                      {step}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Student Attempt Feedback / Error Spotting (If student attempt was spotted) */}
          {data.attempt_feedback && (
            <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-400/25 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-purple-300">
                <Lightbulb className="w-3.5 h-3.5 text-purple-400" />
                <span>{isAr ? 'ملاحظة على محاولتك المكتوبة' : 'Feedback on your attempt'}</span>
              </div>
              <p
                dir={hasArabicText(data.attempt_feedback) ? 'rtl' : 'ltr'}
                className="text-xs text-purple-200/90 leading-relaxed"
              >
                {data.attempt_feedback}
              </p>
            </div>
          )}

          {/* Collapsible Extracted OCR Text */}
          {data.extracted_text && (
            <div className="border-t border-white/[0.06] pt-2">
              <button
                type="button"
                onClick={() => setShowExtracted(!showExtracted)}
                className="w-full flex items-center justify-between text-[11px] text-[#9CA3AF] hover:text-white py-1 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3 h-3" />
                  <span>{isAr ? 'نص السؤال المستخرج (OCR)' : 'Extracted question text (OCR)'}</span>
                </span>
                {showExtracted ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              {showExtracted && (
                <div
                  dir={hasArabicText(data.extracted_text) ? 'rtl' : 'ltr'}
                  className="mt-1.5 p-3 rounded-xl bg-black/50 border border-white/[0.06] text-xs text-[#9CA3AF] leading-relaxed font-mono whitespace-pre-wrap selection:bg-indigo-500/30"
                >
                  {data.extracted_text}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
