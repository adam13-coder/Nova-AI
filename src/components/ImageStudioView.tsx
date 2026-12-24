import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Loader2,
  Repeat2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getAuthHeader } from '../lib/firebase';
import {
  deleteImageHistoryMetadata,
  loadImageHistoryMetadata,
  saveImageHistoryMetadata,
} from '../lib/firestoreStore';
import {
  cacheStudioImage,
  deleteCachedStudioImage,
  getCachedStudioImage,
} from '../lib/imageCache';
import { UI_COPY } from '../lib/i18n';
import type {
  ImageEditOperation,
  ImageHistoryItem,
  UILanguage,
} from '../types/nova';

interface ImageStudioViewProps {
  lang: UILanguage;
  user: User | null;
  defaultImageModel: string;
  cacheVersion: number;
}

interface StyleTemplate {
  id: string;
  labelEn: string;
  labelAr: string;
  image: string;
  operation: ImageEditOperation;
  generatePrompt: string;
  transferPrompt: string;
}

const STYLE_TEMPLATES: StyleTemplate[] = [
  {
    id: 'cyberpunk',
    labelEn: 'Cyberpunk Portrait',
    labelAr: 'بورتريه سايبربانك',
    image: '/src/assets/images/tpl_cyberpunk_portrait_1798056738185.jpg',
    operation: 'cinematic',
    generatePrompt:
      'Ultra-detailed cinematic cyberpunk portrait on a rain-slicked futuristic Tokyo rooftop at night, electric cobalt blue and deep violet neon rim lighting reflecting off sleek dark technical outerwear, shallow depth of field, 50mm lens, authentic film grain, zero text.',
    transferPrompt:
      'Place this exact person into a rain-slicked futuristic cyberpunk rooftop at night with electric cobalt blue and deep violet neon rim lighting, wearing sleek dark futuristic technical outerwear. Strictly preserve the person\'s original facial identity, exact bone structure, eyes, nose, mouth, skin tone, and expression.',
  },
  {
    id: 'cinematic_3d',
    labelEn: 'Cinematic 3D',
    labelAr: 'ثلاثي الأبعاد سينمائي',
    image: '/src/assets/images/tpl_cinematic_3d_1798056737725.jpg',
    operation: 'artistic',
    generatePrompt:
      'High-end stylized 3D CGI cinematic character portrait rendered with Unreal Engine 5 realism, cool sapphire key light and subtle violet rim light, finely sculpted hair and fabric textures, deep charcoal studio backdrop, zero text.',
    transferPrompt:
      'Transform this person into a high-craft stylized 3D cinematic CGI character portrait with cool sapphire key light, soft violet rim lighting, and rich fabric textures against a deep charcoal studio backdrop. Keep the person\'s exact recognizable facial likeness, proportions, eye shape, nose, mouth, and signature features unmistakably preserved.',
  },
  {
    id: 'royal_luxury',
    labelEn: 'Royal Luxury',
    labelAr: 'فخامة ملكية',
    image: '/src/assets/images/tpl_royal_luxury_1798056738255.jpg',
    operation: 'clothing_edit',
    generatePrompt:
      'Editorial royal luxury fashion portrait wearing a structured obsidian velvet coat with subtle antique silver-gold embroidery, dramatic chiaroscuro lighting, dark marble hall backdrop, Hasselblad medium format quality, zero text.',
    transferPrompt:
      'Restyle this exact person into a royal luxury editorial portrait wearing a tailored dark obsidian velvet coat with refined antique silver-gold embroidery inside a dark marble architectural hall with dramatic studio lighting. Strictly preserve the person\'s exact original face, identity, skin tone, and recognizable features.',
  },
  {
    id: 'anime',
    labelEn: 'Anime Cinema',
    labelAr: 'أنمي سينمائي',
    image: '/src/assets/images/tpl_anime_style_1798056737142.jpg',
    operation: 'artistic',
    generatePrompt:
      'Modern theatrical Japanese anime cinema portrait with crisp painterly linework, luminous indigo and silver twilight city bokeh, subtle violet light accents on hair and dark jacket, atmospheric depth, zero text.',
    transferPrompt:
      'Reimagine this person in modern theatrical Japanese anime cinema illustration style against a luminous indigo and silver twilight skyline bokeh with violet highlights on a dark jacket. Preserve their exact recognizable facial identity, hairstyle silhouette, eye expression, and distinguishing characteristics.',
  },
  {
    id: 'studio_photo',
    labelEn: 'Studio Photography',
    labelAr: 'تصوير استوديو احترافي',
    image: '/src/assets/images/tpl_studio_photo_1798056738870.jpg',
    operation: 'lighting_improve',
    generatePrompt:
      'Minimalist luxury monochrome-tinted editorial studio headshot wearing a tailored matte black turtleneck and blazer, crisp Rembrandt softbox key lighting, delicate silver rim light, seamless charcoal backdrop, ultra-sharp Hasselblad photography, zero text.',
    transferPrompt:
      'Transform this photo into a minimalist luxury monochrome-tinted studio editorial portrait wearing a tailored matte black turtleneck and blazer, sculpted Rembrandt key light, subtle silver rim light, and seamless deep charcoal backdrop. Strictly preserve the person\'s exact facial structure, skin texture, eyes, nose, mouth, and identity.',
  },
];

const OPERATIONS: Array<{ id: ImageEditOperation; en: string; ar: string }> = [
  { id: 'custom', en: 'Custom Edit', ar: 'تعديل مخصص' },
  { id: 'background_replace', en: 'Background Replace', ar: 'استبدال الخلفية' },
  { id: 'background_remove', en: 'Background Remove', ar: 'إزالة الخلفية' },
  { id: 'clothing_edit', en: 'Clothing Edit', ar: 'تعديل الملابس' },
  { id: 'lighting_improve', en: 'Lighting Fix', ar: 'تحسين الإضاءة' },
  { id: 'object_remove', en: 'Object Remove', ar: 'إزالة عنصر' },
  { id: 'restoration', en: 'Photo Restoration', ar: 'ترميم الصورة' },
  { id: 'cinematic', en: 'Cinematic Grade', ar: 'طابع سينمائي' },
  { id: 'artistic', en: 'Artistic Style', ar: 'تحويل فني' },
  { id: 'variation', en: 'Variation', ar: 'تنويع إبداعي' },
];

function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel,
  afterLabel,
}: {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel: string;
  afterLabel: string;
}) {
  const [position, setPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updatePos = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(4, Math.min(96, pct)));
  };

  return (
    <div
      ref={containerRef}
      dir="ltr"
      onPointerDown={(e) => {
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updatePos(e.clientX);
      }}
      onPointerMove={(e) => {
        if (draggingRef.current) updatePos(e.clientX);
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      className="relative w-full h-full select-none overflow-hidden rounded-xl bg-[#0b0b0e] cursor-ew-resize"
    >
      <img src={afterUrl} alt={afterLabel} className="w-full h-full object-contain pointer-events-none" />
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <img src={beforeUrl} alt={beforeLabel} className="w-full h-full object-contain" />
      </div>

      <div className="absolute inset-y-0 w-0.5 bg-white/85 pointer-events-none" style={{ left: `${position}%` }}>
        <div className="w-7 h-7 rounded-full bg-white text-zinc-950 shadow-lg flex items-center justify-center absolute top-1/2 -translate-y-1/2 -translate-x-1/2 text-[10px] font-bold">
          ↔
        </div>
      </div>

      <span className="absolute top-3 left-3 text-[11px] font-medium text-white bg-black/65 px-2.5 py-1 rounded-md pointer-events-none">
        {beforeLabel}
      </span>
      <span className="absolute top-3 right-3 text-[11px] font-medium text-white bg-black/65 px-2.5 py-1 rounded-md pointer-events-none">
        {afterLabel}
      </span>
    </div>
  );
}

export function ImageStudioView({
  lang,
  user,
  defaultImageModel,
  cacheVersion,
}: ImageStudioViewProps) {
  const copy = UI_COPY[lang];
  const isAr = lang === 'ar';

  const [mode, setMode] = useState<'generate' | 'edit'>('generate');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [operation, setOperation] = useState<ImageEditOperation>('cinematic');
  const [preserveIdentity, setPreserveIdentity] = useState(true);
  const [model, setModel] = useState(defaultImageModel || 'gemini-3.1-flash-lite-image');
  const [aspectRatio, setAspectRatio] = useState('3:4');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');

  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [sourceBase64, setSourceBase64] = useState<string | null>(null);
  const [sourceMimeType, setSourceMimeType] = useState<string>('image/jpeg');

  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultOriginalUrl, setResultOriginalUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<ImageHistoryItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    if (!user) return;
    loadImageHistoryMetadata(user.uid)
      .then(async (records) => {
        const hydrated = await Promise.all(
          records.map(async (item) => {
            const cached = await getCachedStudioImage(item.localCacheId);
            return cached
              ? { ...item, resultUrl: cached.resultUrl, originalUrl: cached.originalUrl }
              : item;
          })
        );
        if (active) setHistory(hydrated);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.uid, cacheVersion]);

  const applyTemplate = (tpl: StyleTemplate) => {
    setSelectedTemplateId(tpl.id);
    setOperation(tpl.operation);
    setError('');
    if (sourceBase64) {
      setMode('edit');
      setPreserveIdentity(true);
      setPrompt(tpl.transferPrompt);
    } else if (mode === 'edit') {
      setPreserveIdentity(true);
      setPrompt(tpl.transferPrompt);
    } else {
      setPrompt(tpl.generatePrompt);
    }
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(isAr ? 'يرجى رفع صورة بصيغة PNG أو JPEG أو WebP.' : 'Please upload a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 9 * 1024 * 1024) {
      setError(isAr ? 'حجم الصورة يتجاوز الحد الأقصى (9MB).' : 'Image exceeds the 9MB upload limit.');
      return;
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const idx = dataUrl.indexOf(',');
    setSourcePreviewUrl(dataUrl);
    setSourceBase64(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
    setSourceMimeType(file.type);
    setMode('edit');
    setPreserveIdentity(true);

    // If a template is already picked, swap to its face-preserving transfer prompt
    if (selectedTemplateId) {
      const tpl = STYLE_TEMPLATES.find((t) => t.id === selectedTemplateId);
      if (tpl) setPrompt(tpl.transferPrompt);
    }
  };

  const handleLoadSamplePortrait = async () => {
    setError('');
    try {
      const res = await fetch('/src/assets/images/nova_studio_portrait_1798044646502.jpg');
      const blob = await res.blob();
      const file = new File([blob], 'sample-portrait.jpg', { type: blob.type || 'image/jpeg' });
      await handleUploadFile(file);
    } catch {
      setError(isAr ? 'تعذّر تحميل الصورة النموذجية.' : 'Could not load the sample portrait.');
    }
  };

  const handleSubmit = async () => {
    setError('');
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      setError(
        isAr
          ? 'اختر قالباً أو اكتب وصفاً واضحاً للصورة أو التعديل المطلوب.'
          : 'Select a template or enter a prompt describing your image or edit.'
      );
      return;
    }
    if (mode === 'edit' && !sourceBase64) {
      setError(isAr ? 'ارفع صورة أولاً لتطبيق القالب أو التعديل.' : 'Please upload a photo before running a style transfer or edit.');
      return;
    }

    setLoading(true);
    try {
      const authHeaders = await getAuthHeader();
      const endpoint = mode === 'edit' ? '/api/images/edit' : '/api/images/generate';
      const body =
        mode === 'edit'
          ? {
              imageBase64: sourceBase64,
              imageMimeType: sourceMimeType,
              prompt: cleanPrompt,
              operation,
              preserveIdentity,
              model,
              aspectRatio: 'original',
              imageSize: model === 'gemini-nano-banana-3' ? imageSize : undefined,
            }
          : {
              prompt: cleanPrompt,
              model,
              aspectRatio,
              imageSize: model === 'gemini-nano-banana-3' ? imageSize : undefined,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(body),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        imageDataUrl?: string;
        model?: string;
        error?: string;
      };

      if (!res.ok || !payload.imageDataUrl) {
        throw new Error(payload.error || `Image request failed (HTTP ${res.status}).`);
      }

      const nextResult = payload.imageDataUrl;
      const before = mode === 'edit' ? sourcePreviewUrl : null;
      setResultUrl(nextResult);
      setResultOriginalUrl(before);

      const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const entry: ImageHistoryItem = {
        id,
        localCacheId: id,
        mode,
        operation: mode === 'edit' ? operation : 'custom',
        prompt: cleanPrompt,
        model: payload.model || model,
        aspectRatio: mode === 'edit' ? 'original' : aspectRatio,
        preserveIdentity: mode === 'edit' ? preserveIdentity : false,
        createdAt: Date.now(),
        resultUrl: nextResult,
        originalUrl: before || undefined,
      };

      setHistory((prev) => [entry, ...prev].slice(0, 24));
      await cacheStudioImage({
        id,
        resultUrl: nextResult,
        originalUrl: before || undefined,
        createdAt: entry.createdAt,
      });

      if (user) {
        saveImageHistoryMetadata(user.uid, {
          id: entry.id,
          localCacheId: entry.localCacheId,
          mode: entry.mode,
          operation: entry.operation,
          prompt: entry.prompt,
          model: entry.model,
          aspectRatio: entry.aspectRatio,
          preserveIdentity: entry.preserveIdentity,
          createdAt: entry.createdAt,
        }).catch(() => undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = (url: string, label: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-ai-${label}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleUseResultAsInput = () => {
    if (!resultUrl) return;
    const idx = resultUrl.indexOf(',');
    const mimeMatch = resultUrl.match(/^data:(image\/[a-z+]+);base64,/i);
    setSourcePreviewUrl(resultUrl);
    setSourceBase64(idx >= 0 ? resultUrl.slice(idx + 1) : resultUrl);
    setSourceMimeType(mimeMatch?.[1] || 'image/png');
    setMode('edit');
    setPreserveIdentity(true);
    setPrompt('');
  };

  const handleDeleteHistory = async (item: ImageHistoryItem) => {
    setHistory((prev) => prev.filter((h) => h.id !== item.id));
    await deleteCachedStudioImage(item.localCacheId);
    if (user) {
      deleteImageHistoryMetadata(user.uid, item.id).catch(() => undefined);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-[calc(100dvh-4rem)] bg-[#09090b] text-zinc-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Header & Mode Switch */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {copy.studio.title}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">{copy.studio.subtitle}</p>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-xl w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMode('generate')}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                mode === 'generate'
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {copy.studio.modeGenerate}
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                mode === 'edit'
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {copy.studio.modeEdit}
            </button>
          </div>
        </div>

        {/* Creative Templates & Style Presets Gallery */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'القوالب الإبداعية وأنماط التصميم' : 'Creative Templates & Style Presets'}
            </h2>
            <p className="text-xs text-zinc-500">
              {isAr
                ? 'اختر قالباً لتطبيقه مباشرة أو ارفع صورتك لتحويل النمط مع الحفاظ على ملامح وجهك'
                : 'Pick a preset to generate, or upload your photo to transfer the style while preserving your identity'}
            </p>
          </div>

          <div className="flex lg:grid lg:grid-cols-5 gap-3 overflow-x-auto pb-2 lg:pb-0 snap-x snap-mandatory">
            {STYLE_TEMPLATES.map((tpl) => {
              const active = selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`group relative shrink-0 w-[44vw] max-w-[190px] lg:w-auto lg:max-w-none snap-start rounded-2xl overflow-hidden border transition-all cursor-pointer text-start ${
                    active
                      ? 'border-violet-400 shadow-[0_0_24px_-8px_rgba(139,92,246,0.75)]'
                      : 'border-white/[0.08] hover:border-white/25'
                  }`}
                >
                  <div className="aspect-[3/4] bg-[#111114] relative">
                    <img
                      src={tpl.image}
                      alt={isAr ? tpl.labelAr : tpl.labelEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    {active && (
                      <span className="absolute top-2.5 end-2.5 w-6 h-6 rounded-full bg-violet-600 text-white flex items-center justify-center shadow-lg">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <div className="absolute bottom-3 inset-x-3">
                      <p className="text-xs font-semibold text-white leading-snug">
                        {isAr ? tpl.labelAr : tpl.labelEn}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Controls Column */}
          <div className="lg:col-span-5 space-y-5">
            {mode === 'edit' && (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <div className="rounded-xl border border-dashed border-white/15 bg-[#111114] p-4">
                  {sourcePreviewUrl ? (
                    <div className="flex items-center gap-4">
                      <img
                        src={sourcePreviewUrl}
                        alt="Uploaded source"
                        className="w-20 h-20 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-xs font-medium text-white">
                          {isAr ? 'الصورة المرجعية جاهزة' : 'Reference portrait ready'}
                        </p>
                        {selectedTemplateId && (
                          <p className="text-[11px] text-violet-300">
                            {isAr
                              ? `القالب المختار: ${STYLE_TEMPLATES.find((t) => t.id === selectedTemplateId)?.labelAr}`
                              : `Preset active: ${STYLE_TEMPLATES.find((t) => t.id === selectedTemplateId)?.labelEn}`}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs text-zinc-300 hover:text-white underline underline-offset-2 cursor-pointer"
                        >
                          {isAr ? 'تغيير الصورة' : 'Replace photo'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-5 space-y-3">
                      <Upload className="w-6 h-6 text-zinc-500 mx-auto" />
                      <p className="text-xs text-zinc-400">{copy.studio.uploadPrompt}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.12] text-xs font-medium text-white cursor-pointer"
                        >
                          {isAr ? 'ارفع صورتك' : 'Upload Your Photo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLoadSamplePortrait()}
                          className="px-3.5 py-2 rounded-lg border border-white/10 hover:bg-white/[0.04] text-xs text-zinc-300 cursor-pointer"
                        >
                          {copy.studio.loadSample}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    {copy.studio.operationLabel}
                  </label>
                  <select
                    value={operation}
                    onChange={(e) => setOperation(e.target.value as ImageEditOperation)}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-violet-500"
                  >
                    {OPERATIONS.map((op) => (
                      <option key={op.id} value={op.id}>
                        {isAr ? op.ar : op.en}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#111114] border border-white/[0.08] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preserveIdentity}
                    onChange={(e) => setPreserveIdentity(e.target.checked)}
                    className="mt-0.5 accent-violet-600"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                      <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />
                      <span>{copy.studio.preserveIdentityLabel}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-zinc-500">
                      {copy.studio.preserveIdentityHint}
                    </p>
                  </div>
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {copy.studio.promptLabel}
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={1200}
                placeholder={
                  mode === 'edit' ? copy.studio.promptEditPlaceholder : copy.studio.promptGenPlaceholder
                }
                className="w-full px-3.5 py-3 rounded-xl bg-[#111114] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  {isAr ? 'النموذج' : 'Model'}
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/10 text-xs text-zinc-200 focus:outline-none"
                >
                  <option value="gemini-3.1-flash-lite-image">Gemini Flash Image</option>
                  <option value="gemini-nano-banana-3">Nano Banana 3 (HD)</option>
                </select>
              </div>

              {mode === 'generate' ? (
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    {isAr ? 'الأبعاد' : 'Aspect Ratio'}
                  </label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/10 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="3:4">3:4 Portrait</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Vertical</option>
                    <option value="4:3">4:3 Standard</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    {isAr ? 'الدقة' : 'Resolution'}
                  </label>
                  <select
                    value={imageSize}
                    onChange={(e) => setImageSize(e.target.value as '1K' | '2K' | '4K')}
                    disabled={model !== 'gemini-nano-banana-3'}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#111114] border border-white/10 text-xs text-zinc-200 focus:outline-none disabled:opacity-50"
                  >
                    <option value="1K">1K</option>
                    <option value="2K">2K</option>
                    <option value="4K">4K</option>
                  </select>
                </div>
              )}
            </div>

            {mode === 'generate' && model === 'gemini-nano-banana-3' && (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  {isAr ? 'دقة التصدير' : 'Export Resolution'}
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg">
                  {(['1K', '2K', '4K'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setImageSize(sz)}
                      className={`py-1.5 rounded-md text-xs font-medium tabular-nums cursor-pointer ${
                        imageSize === sz ? 'bg-white/12 text-white' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 leading-relaxed">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-semibold text-white shadow-[0_0_24px_-8px_rgba(139,92,246,0.7)] transition-all cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{copy.studio.processing}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{mode === 'edit' ? copy.studio.editBtn : copy.studio.generateBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* Canvas Column */}
          <div className="lg:col-span-7 space-y-6">
            <div className="aspect-[4/3] w-full rounded-2xl border border-white/[0.09] bg-[#111114] overflow-hidden flex items-center justify-center p-3">
              {loading ? (
                <div className="text-center space-y-3">
                  <Loader2 className="w-7 h-7 animate-spin text-violet-400 mx-auto" />
                  <p className="text-xs text-zinc-400">{copy.studio.processing}</p>
                </div>
              ) : resultUrl && resultOriginalUrl ? (
                <BeforeAfterSlider
                  beforeUrl={resultOriginalUrl}
                  afterUrl={resultUrl}
                  beforeLabel={copy.studio.beforeLabel}
                  afterLabel={copy.studio.afterLabel}
                />
              ) : resultUrl ? (
                <img
                  src={resultUrl}
                  alt="Generated artwork"
                  className="w-full h-full object-contain rounded-xl"
                />
              ) : (
                <div className="text-center space-y-2.5 max-w-xs px-4">
                  <ImageIcon className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-sm text-zinc-300 font-medium">
                    {isAr ? 'مساحة العرض جاهزة' : 'Canvas Ready'}
                  </p>
                  <p className="text-xs text-zinc-500 leading-relaxed">
                    {isAr
                      ? 'اختر أحد القوالب بالأعلى أو ارفع صورتك لتحويل النمط مع مقارنة مباشرة قبل وبعد.'
                      : 'Pick a style template above or upload your portrait to preview before-and-after AI edits.'}
                  </p>
                </div>
              )}
            </div>

            {resultUrl && !loading && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDownload(resultUrl, mode)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{copy.studio.download}</span>
                </button>
                <button
                  type="button"
                  onClick={handleUseResultAsInput}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <Repeat2 className="w-3.5 h-3.5" />
                  <span>{copy.studio.useAsInput}</span>
                </button>
              </div>
            )}

            {/* Studio History */}
            <div className="pt-6 border-t border-white/[0.08]">
              <h2 className="text-sm font-semibold text-white mb-4">{copy.studio.historyTitle}</h2>
              {history.length === 0 ? (
                <p className="text-xs text-zinc-500">{copy.studio.historyEmpty}</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="group relative rounded-xl overflow-hidden border border-white/[0.08] bg-[#111114] aspect-square"
                    >
                      {item.resultUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            setResultUrl(item.resultUrl || null);
                            setResultOriginalUrl(item.originalUrl || null);
                          }}
                          className="w-full h-full cursor-pointer"
                        >
                          <img src={item.resultUrl} alt={item.prompt} className="w-full h-full object-cover" />
                        </button>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-2 text-center text-[11px] text-zinc-500">
                          {item.prompt.slice(0, 48)}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteHistory(item)}
                        aria-label="Delete history entry"
                        className="absolute top-2 end-2 p-1.5 rounded-lg bg-black/70 text-zinc-300 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
