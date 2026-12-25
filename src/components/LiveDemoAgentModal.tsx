import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Send, Sparkles, Store, X, Zap } from 'lucide-react';

interface LiveDemoAgentModalProps {
  open: boolean;
  onClose: () => void;
  onStartBuilder: () => void;
}

interface DemoMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_QUESTIONS = [
  'إيه المنيو والأسعار؟',
  'في توصيل للقاهرة والجيزة؟',
  'مواعيد العمل إمتى؟',
  'طرق الدفع المتاحة؟',
  'عندكم عروض النهاردة؟',
];

function getDemoReply(rawInput: string): string {
  const q = rawInput.toLowerCase();

  if (/(منيو|اسعار|أسعار|سعر|بكام|وجب|شاورما|كفت|برجر|menu|price)/.test(q)) {
    return [
      'أكيد يا فندم! دي أشهر وجبات مطعم **طعم زمان** النهاردة:',
      '• وجبة شاورما فراخ أو لحمة (سندوتش + بطاطس + تومية): **135 ج.م**',
      '• نص فرخة مشوية على الفحم + أرز بسمتي وسلطات: **195 ج.م**',
      '• صينية مشويات العائلة (تكفي 4 أفراد): **680 ج.م**',
      '• برجر كلاسيك دبل + بيبسي وبطاطس: **165 ج.م**',
      'تحب أجهزلك أوردر حالا؟',
    ].join('\n');
  }

  if (/(توصيل|ديليفري|دليفري|شحن|يوصل|القاهرة|الجيزة|اكتوبر|معادي|مدينتي|deliver)/.test(q)) {
    return 'عندنا توصيل سريع خلال **35–50 دقيقة** لكل مناطق القاهرة والجيزة ومدينة نصر والمعادي والتجمع والمهندسين والشيخ زايد. رسوم التوصيل **30 ج.م فقط**، ومجانية للطلبات فوق **400 ج.م**!';
  }

  if (/(مواعيد|وقت|فاتح|تفتحوا|تقفلوا|شغالين|ساعة|ساعات|hour|open)/.test(q)) {
    return 'إحنا شغالين معاك كل يوم طوال الأسبوع من **12:00 الظهر لحد 2:00 الفجر**، والجمعة من بعد الصلاة مباشرة لحد **3:00 الفجر**. أهلاً بيك في أي وقت!';
  }

  if (/(دفع|كاش|فودافون|فيزا|بطاقة|انستاباي|تحويل|pay|cash)/.test(q)) {
    return 'متاح الدفع بالطريقة اللي تريحك:\n• الدفع عند الاستلام (كاش)\n• فودافون كاش\n• إنستاباي (InstaPay)\n• فيزا أو ماستركارد أونلاين.';
  }

  if (/(عرض|عروض|خصم|تخفيض|كومبو|بوكس|offer|deal)/.test(q)) {
    return '🔥 عرض اليوم الحصري:\n**بوكس الصحاب**: 4 سندوتشات شاورما + 2 بطاطس لارج + لتر بيبسي + 4 صوصات بـ **399 ج.م بس** بدل 520 ج.م! العرض متاح للطلبات الأونلاين النهاردة.';
  }

  if (/(عنوان|فين|مكان|فرع|فروع|location|address)/.test(q)) {
    return 'فروعنا موجودة في:\n• الفرع الرئيسي: مدينة نصر — شارع عباس العقاد\n• فرع المهندسين: شارع جامعة الدول العربية\nوتقدر تطلب توصيل لحد باب البيت في دقايق!';
  }

  if (/(طلب|أوردر|اوردر|احجز|حجز|واتس|تليفون|رقم|order|call)/.test(q)) {
    return 'يا هلا بيك! اكتبلي الطلب اللي تحبه (الصنف + الكمية + المنطقة ورقم الموبايل)، وهبعتلك تأكيد الأوردر فوراً خلال ثواني.';
  }

  if (/(سلام|مرحبا|اهلا|أهلا|هاي|ازيك|صباح|مساء|hello|hi)/.test(q)) {
    return 'أهلاً بيك يا فندم في **مطعم طعم زمان**! منورنا. أقدر أساعدك في المنيو والأسعار، عروض اليوم، مواعيد العمل، أو أجهزلك أوردر توصيل فوراً.';
  }

  return 'تحت أمرك يا فندم! دي مجرد تجربة حية لوكيل ذكاء اصطناعي معمول بـ **Nova AI**. جرّب تسألني مثلاً عن **المنيو والأسعار**، **التوصيل**، **عروض النهاردة**، أو **مواعيد العمل** — وتخيل إن وكيل مشروعك هيرد على عملائك بنفس السرعة والأسلوب 24/7!';
}

export function LiveDemoAgentModal({ open, onClose, onStartBuilder }: LiveDemoAgentModalProps) {
  const [messages, setMessages] = useState<DemoMessage[]>([
    {
      id: 'demo_init',
      role: 'assistant',
      content:
        'أهلاً بيك يا فندم في **مطعم طعم زمان**! أنا موظف الذكاء الاصطناعي الخاص بالمطعم (مثال حي مجاني). اسألني عن المنيو والأسعار، التوصيل، العروض، أو مواعيد العمل وشوف بنفسك إزاي برد على العملاء فوراً!',
    },
  ]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, typing]);

  if (!open) return null;

  const sendText = (raw: string) => {
    const text = raw.trim();
    if (!text || typing) return;

    const userMsg: DemoMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setTyping(true);

    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: getDemoReply(text),
        },
      ]);
      setTyping(false);
    }, 450);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendText(input);
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl h-[min(86vh,680px)] flex flex-col bg-gradient-to-b from-[#13131A] to-[#0B0D12] border border-emerald-500/30 rounded-2xl sm:rounded-3xl shadow-[0_0_60px_-15px_rgba(16,185,129,0.3)] text-zinc-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 p-4 border-b border-white/[0.08] bg-[#0F1118]/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md">
                <Store className="w-5 h-5" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0F1118]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white truncate">مطعم طعم زمان — تجربة حية</h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 shrink-0">
                  مجاناً
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                مثال حي لوكيل خدمة عملاء مصري يرد 24/7
              </p>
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

        {/* Quick Chips */}
        <div className="shrink-0 px-4 py-2.5 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto">
          {QUICK_QUESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => sendText(chip)}
              disabled={typing}
              className="px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/30 text-[11px] text-zinc-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'assistant' && (
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                translate="no"
                className={`notranslate max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white rounded-br-none'
                    : 'bg-[#171923] border border-white/10 text-zinc-200 rounded-bl-none'
                }`}
              >
                {m.content.replace(/\*\*/g, '')}
              </div>
            </div>
          ))}

          {typing && (
            <div className="flex items-start gap-2.5 justify-start">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="rounded-2xl rounded-bl-none px-3.5 py-2.5 bg-[#171923] border border-white/10 text-zinc-400 text-xs flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>يكتب الرد الآن...</span>
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <form onSubmit={handleSubmit} className="shrink-0 p-3 border-t border-white/[0.08] bg-[#0F1118]/90 flex items-center gap-2">
          <input
            type="text"
            translate="no"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="جرّب اسأل: إيه المنيو؟ أو في توصيل للمعادي؟"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={typing}
            className="notranslate flex-1 bg-[#1A1A24] border border-white/15 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 outline-none"
          />
          <button
            type="submit"
            disabled={typing || !input.trim()}
            className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            aria-label="إرسال"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Conversion CTA Footer */}
        <div className="shrink-0 px-4 py-3 bg-gradient-to-r from-violet-950/60 via-purple-950/50 to-emerald-950/50 border-t border-violet-500/30 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span className="text-[11px] text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>عجبك المثال؟ اصنع وكيل مخصص لمشروعك في دقيقة!</span>
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartBuilder();
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-white font-bold text-xs shadow-lg transition-all cursor-pointer shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-amber-300" />
            <span>اصنع وكيلك الآن (250 ج.م)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
