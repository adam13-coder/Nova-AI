import { ArrowRight, Check, Download, Image as ImageIcon, Layers, MessageSquare, Play, Sparkles } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import type { AppView, ProviderStatusInfo, UILanguage } from '../types/nova';

interface HomeViewProps {
  lang: UILanguage;
  isInstalled: boolean;
  onInstallClick: () => void;
  onNavigate: (view: AppView) => void;
  onStartPrompt: (prompt: string) => void;
  onOpenDemo: () => void;
  providers: ProviderStatusInfo[];
}

const STARTER_PROMPTS = {
  en: [
    'Who is the founder of NOVA?',
    'Explain how transformers handle long context windows',
    'Write a clean TypeScript binary search with edge cases',
  ],
  ar: [
    'من هو مؤسس نوفا؟',
    'اشرح الفرق بين الذكاء الاصطناعي التوليدي والتعلم العميق',
    'اكتب خطة عملية لتعلم البرمجة وتطوير الويب من الصفر',
  ],
};

export function HomeView({
  lang,
  isInstalled,
  onInstallClick,
  onNavigate,
  onStartPrompt,
  onOpenDemo,
  providers,
}: HomeViewProps) {
  const copy = UI_COPY[lang];
  const isAr = lang === 'ar';
  const prompts = STARTER_PROMPTS[lang];

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="bg-[#09090b] text-zinc-100">
      {/* Hero Section */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 start-1/2 -translate-x-1/2 w-[min(90vw,720px)] h-72 rounded-full bg-gradient-to-r from-blue-600/18 via-violet-600/18 to-slate-400/10 blur-3xl"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-14 sm:pt-14 sm:pb-20 lg:pt-20 lg:pb-28">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wide text-violet-300/90 mb-3 sm:mb-4">
                {copy.hero.eyebrow}
              </p>
              <h1 className="text-[1.95rem] sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.15] tracking-tight text-white">
                {copy.hero.title}
              </h1>
              <p className="mt-4 sm:mt-6 text-sm sm:text-[1.0625rem] text-zinc-400 leading-relaxed max-w-xl">
                {copy.hero.subtitle}
              </p>

              {/* Primary Install Button ("حمّل الآن") + Workspace CTAs */}
              <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={onInstallClick}
                  disabled={isInstalled}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white font-semibold text-sm shadow-[0_0_24px_-6px_rgba(139,92,246,0.65)] transition-all cursor-pointer disabled:bg-none disabled:bg-white/10 disabled:text-zinc-300 disabled:shadow-none disabled:cursor-default whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  {isInstalled ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{copy.hero.installedLabel}</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>{copy.hero.installBtn}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('chat')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-zinc-100 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <span>{copy.hero.chatCta}</span>
                  <ArrowRight className={`w-4 h-4 ${isAr ? 'rotate-180' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('studio')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <span>{copy.hero.studioCta}</span>
                </button>
              </div>

              {/* AI Agent Builder & Free Live Demo Buttons */}
              <div className="mt-4 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('builder')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 border border-violet-400/40 text-xs sm:text-sm font-bold text-white shadow-[0_0_20px_-5px_rgba(139,92,246,0.55)] transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[42px]"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>{isAr ? 'اصنع وكيل الذكاء الاصطناعي' : 'Create AI Agent'}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenDemo}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-emerald-500/15 border border-emerald-400/30 hover:border-emerald-400/60 text-xs sm:text-sm font-semibold text-emerald-200 hover:text-emerald-100 transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[42px]"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isAr ? 'جرّب الوكيل مجاناً' : 'Try Agent Free'}</span>
                </button>
              </div>

            <div className="mt-8 pt-6 border-t border-white/[0.08] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span>Google Gemini</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'عربي RTL وإنجليزي' : 'Arabic RTL & English'}</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'تطبيق PWA قابل للتثبيت' : 'Installable PWA'}</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden border border-white/[0.09] bg-[#111114]">
              <img
                src="/src/assets/images/nova_hero_obsidian_1798044646531.jpg"
                alt="NOVA AI obsidian prism sculpture"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover lg:h-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#09090b]/85 via-[#09090b]/15 to-transparent" />
              <div className="absolute bottom-5 inset-x-5 flex items-end justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">NOVA AI</p>
                  <p className="text-xs text-zinc-300/90 mt-0.5">
                    {isAr
                      ? 'ذكاء حواري واستوديو صور في منصة واحدة'
                      : 'Conversational intelligence and visual synthesis in one workspace'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      </section>

      {/* Capabilities Band */}
      <section className="border-t border-white/[0.07] max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-20">
        {/* NOVA Chat Showcase */}
        <div className="grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <div className="flex items-center gap-2 text-xs text-violet-300/90 mb-3">
              <MessageSquare className="w-4 h-4" />
              <span>{isAr ? '01. المحادثة الذكية' : '01. Conversational Intelligence'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {copy.home.chatTitle}
            </h2>
            <p className="mt-4 text-sm sm:text-[0.95rem] text-zinc-400 leading-relaxed">
              {copy.home.chatDesc}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-violet-300 hover:text-violet-200 transition-colors cursor-pointer"
            >
              <span>{copy.hero.chatCta}</span>
              <ArrowRight className={`w-4 h-4 ${isAr ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className="lg:col-span-7 divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
            {prompts.map((promptText) => (
              <button
                key={promptText}
                type="button"
                onClick={() => onStartPrompt(promptText)}
                className="w-full py-5 px-2 flex items-center justify-between gap-4 text-start group hover:bg-white/[0.02] transition-colors cursor-pointer"
              >
                <span className="text-sm sm:text-[0.95rem] text-zinc-200 group-hover:text-white transition-colors">
                  {promptText}
                </span>
                <span className="text-xs text-zinc-500 group-hover:text-violet-300 whitespace-nowrap shrink-0 transition-colors">
                  {copy.home.tryPrompt}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* NOVA Image Studio Showcase */}
        <div className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 grid grid-cols-12 gap-4 items-stretch">
            <div className="col-span-7 rounded-2xl overflow-hidden border border-white/[0.09] bg-[#111114] aspect-[16/10] sm:aspect-auto">
              <img
                src="/src/assets/images/nova_studio_architecture_1798044648943.jpg"
                alt="Architectural twilight scene created for NOVA Image Studio"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="col-span-5 rounded-2xl overflow-hidden border border-white/[0.09] bg-[#111114] aspect-[3/4]">
              <img
                src="/src/assets/images/nova_studio_portrait_1798044646502.jpg"
                alt="Studio portrait demonstrating identity-preserving photo editing"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="flex items-center gap-2 text-xs text-blue-300/90 mb-3">
              <ImageIcon className="w-4 h-4" />
              <span>{isAr ? '02. استوديو الصور' : '02. Visual Synthesis & Editing'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {copy.home.studioTitle}
            </h2>
            <p className="mt-4 text-sm sm:text-[0.95rem] text-zinc-400 leading-relaxed">
              {copy.home.studioDesc}
            </p>
            <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span>{isAr ? 'تبديل الخلفية' : 'Background Replace'}</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'تحسين الإضاءة' : 'Relighting'}</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'الحفاظ على ملامح الوجه' : 'Identity Preservation'}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-blue-300 hover:text-blue-200 transition-colors cursor-pointer"
            >
              <span>{copy.hero.studioCta}</span>
              <ArrowRight className={`w-4 h-4 ${isAr ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Architecture & Multi-Provider Status */}
        <div className="grid lg:grid-cols-12 gap-10 items-start pt-12 border-t border-white/[0.07]">
          <div className="lg:col-span-5">
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-3">
              <Layers className="w-4 h-4" />
              <span>{isAr ? '03. البنية التقنية' : '03. Provider Architecture'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {copy.home.archTitle}
            </h2>
            <p className="mt-4 text-sm text-zinc-400 leading-relaxed">
              {copy.home.archDesc}
            </p>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-3 gap-6">
            {(providers[0]?.models?.length
              ? providers[0].models
              : [
                  {
                    id: 'gemini-helium',
                    label: 'Gemini Helium',
                    description: 'Ultra-fast bilingual chat, vision, and coding',
                    tier: 'standard',
                    supportsThinking: true,
                    supportsVision: true,
                  },
                  {
                    id: 'gemini-3.5-flash-lite',
                    label: 'Gemini Flash Lite',
                    description: 'Lowest-latency responses for everyday tasks',
                    tier: 'fast',
                    supportsThinking: true,
                    supportsVision: true,
                  },
                  {
                    id: 'gemini-4-neon',
                    label: 'Gemini 4 Neon',
                    description: 'Deep analytical reasoning, math, and architecture',
                    tier: 'advanced',
                    supportsThinking: true,
                    supportsVision: true,
                  },
                ]
            ).map((m) => (
              <div
                key={m.id}
                className="p-5 rounded-xl bg-[#111114] border border-white/[0.08]"
              >
                <p className="text-sm font-semibold text-white">{m.label}</p>
                <p className="text-xs mt-1.5 text-violet-300 font-mono">{m.id}</p>
                <p className="text-xs text-zinc-500 mt-3 leading-relaxed">
                  {m.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
