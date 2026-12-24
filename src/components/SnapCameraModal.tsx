import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FolderOpen,
  RefreshCw,
  Sparkles,
  SwitchCamera,
  X,
} from 'lucide-react';
import type { UILanguage } from '../types/nova';

interface SnapCameraModalProps {
  open: boolean;
  onClose: () => void;
  lang: UILanguage;
  onCapture: (captured: { imageBase64: string; mimeType: string }) => void;
}

export function SnapCameraModal({ open, onClose, lang, onCapture }: SnapCameraModalProps) {
  const isAr = lang === 'ar';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      setIsInitializing(true);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera not supported by this browser.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر الوصول إلى الكاميرا. يرجى تفعيل الصلاحية أو اختيار صورة من المعرض.'
              : 'Unable to access camera. Please allow permission or select a file.'
        );
      } finally {
        setIsInitializing(false);
      }
    },
    [isAr, stopStream]
  );

  useEffect(() => {
    if (open) {
      setCapturedImage(null);
      void startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, startCamera, stopStream]);

  if (!open) return null;

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
  };

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Crop center 84% width and 60% height to frame the question tightly
    const cropW = Math.round(vw * 0.84);
    const cropH = Math.round(vh * 0.62);
    const cropX = Math.round((vw - cropW) / 2);
    const cropY = Math.round((vh - cropH) / 2);

    canvas.width = cropW;
    canvas.height = cropH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    const base64Data = canvas.toDataURL('image/jpeg', 0.92);
    setCapturedImage(base64Data);
    stopStream();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setCapturedImage(result);
      stopStream();
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleConfirmAndSolve = () => {
    if (!capturedImage) return;
    onCapture({
      imageBase64: capturedImage,
      mimeType: 'image/jpeg',
    });
    onClose();
  };

  const handleRetake = () => {
    setCapturedImage(null);
    void startCamera(facingMode);
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md nova-fade-in"
    >
      <div className="w-full max-w-xl rounded-3xl aurora-glass border border-white/[0.14] overflow-hidden shadow-[0_24px_80px_-20px_rgba(56,189,248,0.4)] flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center text-white">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>{isAr ? 'تصوير الواجب والحل المباشر' : 'Snap-to-Solve Camera'}</span>
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
              </h3>
              <p className="text-[11px] text-[#9CA3AF]">
                {isAr
                  ? 'وجّه الكاميرا نحو السؤال أو المسألة'
                  : 'Point camera at homework or exercise'}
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

        {/* Viewfinder / Preview Area */}
        <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden min-h-[340px]">
          {capturedImage ? (
            <div className="relative w-full h-full flex items-center justify-center p-3">
              <img
                src={capturedImage}
                alt="Captured question"
                className="max-h-[55vh] w-auto max-w-full object-contain rounded-2xl border border-sky-400/30 shadow-2xl"
              />
              <div className="absolute top-6 start-6 px-3 py-1 rounded-full bg-black/70 backdrop-blur-md text-[11px] font-semibold text-sky-200 border border-sky-400/30">
                {isAr ? 'تم تحديد المسألة بنجاح' : 'Exercise focused'}
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover max-h-[55vh]"
              />

              {/* Interactive Crop Frame Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
                <div className="relative w-[86%] h-[72%] rounded-2xl border-2 border-dashed border-sky-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  {/* Corner Target Markers */}
                  <div className="absolute -top-1 -start-1 w-4 h-4 border-t-3 border-s-3 border-sky-300 rounded-tl-sm" />
                  <div className="absolute -top-1 -end-1 w-4 h-4 border-t-3 border-e-3 border-sky-300 rounded-tr-sm" />
                  <div className="absolute -bottom-1 -start-1 w-4 h-4 border-b-3 border-s-3 border-sky-300 rounded-bl-sm" />
                  <div className="absolute -bottom-1 -end-1 w-4 h-4 border-b-3 border-e-3 border-sky-300 rounded-br-sm" />

                  <div className="absolute bottom-2 inset-x-0 text-center">
                    <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md text-[11px] font-medium text-sky-200 border border-sky-400/30">
                      {isAr
                        ? 'ضع السؤال داخل هذا الإطار'
                        : 'Fit question inside this crop box'}
                    </span>
                  </div>
                </div>
              </div>

              {cameraError && (
                <div className="absolute inset-0 bg-black/90 p-6 flex flex-col items-center justify-center text-center gap-3">
                  <p className="text-xs text-rose-300 max-w-xs">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-2xl bg-white/[0.1] hover:bg-white/[0.2] text-xs font-semibold text-white border border-white/20 transition-all cursor-pointer flex items-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4 text-sky-300" />
                    <span>{isAr ? 'اختيار صورة من الجهاز' : 'Choose image file'}</span>
                  </button>
                </div>
              )}
            </>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelect}
          />
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-white/[0.08] flex items-center justify-between gap-3 bg-[#0B0D12]">
          {capturedImage ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="py-2.5 px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-[#D1D5DB] transition-all cursor-pointer flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isAr ? 'إعادة التصوير' : 'Retake'}</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmAndSolve}
                className="flex-1 py-3 px-5 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 hover:from-sky-400 hover:to-purple-500 text-xs sm:text-sm font-bold text-white shadow-lg shadow-sky-500/30 transition-transform active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>{isAr ? 'حل المسألة فوراً' : 'Solve Now'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={isAr ? 'رفع من المعرض' : 'Upload from gallery'}
                className="p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-[#9CA3AF] hover:text-white transition-colors cursor-pointer"
              >
                <FolderOpen className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleTakeSnapshot}
                disabled={isInitializing || Boolean(cameraError)}
                aria-label={isAr ? 'التقاط الصورة' : 'Take snapshot'}
                className="w-14 h-14 rounded-full bg-gradient-to-r from-sky-400 via-indigo-500 to-purple-500 hover:from-sky-300 hover:to-purple-400 p-1 flex items-center justify-center shadow-[0_0_25px_-5px_rgba(56,189,248,0.7)] transition-transform active:scale-95 cursor-pointer disabled:opacity-40"
              >
                <div className="w-full h-full rounded-full border-2 border-white/80 bg-white/20 flex items-center justify-center">
                  <div className="w-4 h-4 rounded-full bg-white shadow" />
                </div>
              </button>

              <button
                type="button"
                onClick={handleFlipCamera}
                title={isAr ? 'تبديل الكاميرا' : 'Switch camera'}
                className="p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-[#9CA3AF] hover:text-white transition-colors cursor-pointer"
              >
                <SwitchCamera className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
