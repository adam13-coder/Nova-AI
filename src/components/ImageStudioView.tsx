import { useEffect, useRef, useState } from 'react';
import {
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
      <img
        src={afterUrl}
        alt={afterLabel}
        className="w-full h-full object-contain pointer-events-none"
      />
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <img
          src={beforeUrl}
          alt={beforeLabel}
          className="w-full h-full object-contain"
        />
      </div>

      {/* Divider handle */}
      <div
        className="absolute inset-y-0 w-0.5 bg-white/85 pointer-events-none"
        style={{ left: `${position}%` }}
      >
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
  const [prompt, setPrompt] = useState('');
  const [operation, setOperation] = useState<ImageEditOperation>('background_replace');
  const [preserveIdentity, setPreserveIdentity] = useState(true);
  const [model, setModel] = useState(defaultImageModel || 'gemini-3.1-flash-lite-image');
  const [aspectRatio, setAspectRatio] = useState('1:1');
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

  // Load history metadata from Firestore + hydrate images from IndexedDB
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
      setError(isAr ? 'اكتب وصفاً واضحاً للصورة أو التعديل المطلوب.' : 'Please enter a prompt describing your image or edit.');
      return;
    }
    if (mode === 'edit' && !sourceBase64) {
      setError(isAr ? 'ارفع صورة أولاً قبل تطبيق التعديل.' : 'Please upload a photo before running an AI edit.');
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
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-[calc(100vh-4rem)] bg-[#09090b] text-zinc-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.08]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {copy.studio.title}
            </h1>
            <p className="text-sm text-zinc-400 mt-1">{copy.studio.subtitle}</p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-xl self-start">
            <button
              type="button"
              onClick={() => setMode('generate')}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'generate' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {copy.studio.modeGenerate}
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'edit' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {copy.studio.modeEdit}
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 mt-8 items-start">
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
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-xs font-medium text-white">
                          {isAr ? 'الصورة المرجعية جاهزة' : 'Reference image loaded'}
                        </p>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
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
                          {isAr ? 'اختيار صورة' : 'Choose Image'}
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
                    <option value="1:1">1:1 Square</option>
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                    <option value="4:3">4:3 Standard</option>
                    <option value="3:4">3:4 Editorial</option>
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
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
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
                      ? 'اكتب وصفاً لتوليد صورة جديدة أو ارفع صورة لتجربة التعديل الاحترافي مع المقارنة المباشرة قبل وبعد.'
                      : 'Enter a prompt to generate artwork or upload a photo to compare before-and-after AI edits.'}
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
                          <img
                            src={item.resultUrl}
                            alt={item.prompt}
                            className="w-full h-full object-cover"
                          />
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
