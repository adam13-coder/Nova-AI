import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FolderOpen,
  RefreshCw,
  Sparkles,
  SwitchCamera,
  X,
  Zap,
  ZapOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { UILanguage } from '../types/nova';

interface SnapCameraModalProps {
  open: boolean;
  onClose: () => void;
  lang: UILanguage;
  onCapture: (captured: { imageBase64: string; mimeType: string }) => void;
}

interface CropBox {
  x: number; // 0 - 100%
  y: number; // 0 - 100%
  w: number; // 0 - 100%
  h: number; // 0 - 100%
}

type DragAction = 'move' | 'nw' | 'ne' | 'se' | 'sw' | null;

const DEFAULT_CROP_BOX: CropBox = { x: 8, y: 14, w: 84, h: 62 };

export function SnapCameraModal({ open, onClose, lang, onCapture }: SnapCameraModalProps) {
  const isAr = lang === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewImgRef = useRef<HTMLImageElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);

  // Manual Camera Controls
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);

  // Interactive Draggable & Resizable Crop Box (0 - 100%)
  const [cropBox, setCropBox] = useState<CropBox>(DEFAULT_CROP_BOX);
  const dragRef = useRef<{
    action: DragAction;
    startX: number;
    startY: number;
    startBox: CropBox;
  }>({
    action: null,
    startX: 0,
    startY: 0,
    startBox: DEFAULT_CROP_BOX,
  });

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchAvailable(false);
  }, []);

  const inspectTrackCapabilities = useCallback((stream: MediaStream) => {
    const track = stream.getVideoTracks()[0];
    if (!track) return;

    try {
      if (typeof track.getCapabilities === 'function') {
        const capabilities = track.getCapabilities() as {
          torch?: boolean;
          zoom?: { min: number; max: number; step: number };
        };
        setTorchAvailable(Boolean(capabilities?.torch));
      }
    } catch {
      setTorchAvailable(false);
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      setIsInitializing(true);
      setCropBox(DEFAULT_CROP_BOX);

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
        inspectTrackCapabilities(stream);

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
    [inspectTrackCapabilities, isAr, stopStream]
  );

  useEffect(() => {
    if (open) {
      setCapturedImage(null);
      setZoomLevel(1);
      setFocusPoint(null);
      void startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, startCamera, stopStream]);

  // Handle Torch Toggle
  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const nextTorch = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextTorch } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      // Ignore if device ignores torch
    }
  };

  // Handle Zoom change
  const handleZoomChange = (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(3, nextZoom));
    setZoomLevel(clamped);

    const track = streamRef.current?.getVideoTracks()[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        void track.applyConstraints({
          advanced: [{ zoom: clamped } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        // Fallback to CSS digital zoom
      }
    }
  };

  // Tap-to-Focus
  const handleTapToFocus = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    // Only trigger if user clicked outside the active drag handles
    if (dragRef.current.action !== null) return;
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    const x = clientX - rect.left;
    const y = clientY - rect.top;

    setFocusPoint({ x, y });
    setTimeout(() => {
      setFocusPoint(null);
    }, 1200);

    const track = streamRef.current?.getVideoTracks()[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        void track.applyConstraints({
          advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        // Ignore unsupported focus
      }
    }
  };

  // Interactive Drag & Resize Handlers (Touch & Mouse with touch-action: none)
  const startDrag = (action: DragAction, clientX: number, clientY: number) => {
    dragRef.current = {
      action,
      startX: clientX,
      startY: clientY,
      startBox: { ...cropBox },
    };
  };

  const handlePointerDown = (action: DragAction) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    startDrag(action, e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const { action, startX, startY, startBox } = dragRef.current;
    if (!action || !containerRef.current) return;
    e.preventDefault();

    const rect = containerRef.current.getBoundingClientRect();
    const dx = ((e.clientX - startX) / rect.width) * 100;
    const dy = ((e.clientY - startY) / rect.height) * 100;

    const MIN_W = 15;
    const MIN_H = 12;

    setCropBox(() => {
      let next = { ...startBox };

      if (action === 'move') {
        const maxX = 100 - startBox.w;
        const maxY = 100 - startBox.h;
        next.x = Math.max(0, Math.min(maxX, startBox.x + dx));
        next.y = Math.max(0, Math.min(maxY, startBox.y + dy));
      } else if (action === 'se') {
        next.w = Math.max(MIN_W, Math.min(100 - startBox.x, startBox.w + dx));
        next.h = Math.max(MIN_H, Math.min(100 - startBox.y, startBox.h + dy));
      } else if (action === 'sw') {
        const targetX = Math.max(0, Math.min(startBox.x + startBox.w - MIN_W, startBox.x + dx));
        next.w = startBox.x + startBox.w - targetX;
        next.x = targetX;
        next.h = Math.max(MIN_H, Math.min(100 - startBox.y, startBox.h + dy));
      } else if (action === 'ne') {
        const targetY = Math.max(0, Math.min(startBox.y + startBox.h - MIN_H, startBox.y + dy));
        next.h = startBox.y + startBox.h - targetY;
        next.y = targetY;
        next.w = Math.max(MIN_W, Math.min(100 - startBox.x, startBox.w + dx));
      } else if (action === 'nw') {
        const targetX = Math.max(0, Math.min(startBox.x + startBox.w - MIN_W, startBox.x + dx));
        const targetY = Math.max(0, Math.min(startBox.y + startBox.h - MIN_H, startBox.y + dy));
        next.w = startBox.x + startBox.w - targetX;
        next.h = startBox.y + startBox.h - targetY;
        next.x = targetX;
        next.y = targetY;
      }

      return next;
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (dragRef.current.action) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      dragRef.current.action = null;
    }
  };

  // Take Snapshot using the exact interactive crop coordinates
  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Apply digital zoom and crop box mapping
    const cropX = Math.round((cropBox.x / 100) * vw);
    const cropY = Math.round((cropBox.y / 100) * vh);
    const cropW = Math.round((cropBox.w / 100) * vw);
    const cropH = Math.round((cropBox.h / 100) * vh);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(10, cropW);
    canvas.height = Math.max(10, cropH);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);

    const base64Data = canvas.toDataURL('image/jpeg', 0.94);
    setCapturedImage(base64Data);
    // Reset crop box for further fine-tuning on preview screen if desired
    setCropBox({ x: 4, y: 4, w: 92, h: 92 });
    stopStream();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setCapturedImage(result);
      setCropBox({ x: 6, y: 8, w: 88, h: 84 });
      stopStream();
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Confirm and slice preview image if adjusted
  const handleConfirmAndSolve = () => {
    if (!capturedImage) return;

    const img = previewImgRef.current;
    if (!img) {
      onCapture({ imageBase64: capturedImage, mimeType: 'image/jpeg' });
      onClose();
      return;
    }

    // If crop box is near full, send original
    if (cropBox.x <= 4 && cropBox.y <= 4 && cropBox.w >= 92 && cropBox.h >= 92) {
      onCapture({ imageBase64: capturedImage, mimeType: 'image/jpeg' });
      onClose();
      return;
    }

    // Secondary fine-tune slice on the preview screen
    const natW = img.naturalWidth || 800;
    const natH = img.naturalHeight || 600;

    const sliceX = Math.round((cropBox.x / 100) * natW);
    const sliceY = Math.round((cropBox.y / 100) * natH);
    const sliceW = Math.round((cropBox.w / 100) * natW);
    const sliceH = Math.round((cropBox.h / 100) * natH);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(10, sliceW);
    canvas.height = Math.max(10, sliceH);
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.drawImage(img, sliceX, sliceY, sliceW, sliceH, 0, 0, canvas.width, canvas.height);
      const refinedBase64 = canvas.toDataURL('image/jpeg', 0.94);
      onCapture({ imageBase64: refinedBase64, mimeType: 'image/jpeg' });
    } else {
      onCapture({ imageBase64: capturedImage, mimeType: 'image/jpeg' });
    }
    onClose();
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setCropBox(DEFAULT_CROP_BOX);
    void startCamera(facingMode);
  };

  if (!open) return null;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/85 backdrop-blur-md nova-fade-in select-none"
    >
      <div className="w-full max-w-xl rounded-3xl aurora-glass border border-white/[0.14] overflow-hidden shadow-[0_24px_80px_-20px_rgba(56,189,248,0.4)] flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-[#0B0D12]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                <span>{isAr ? 'تصوير وحل المسائل فوراً' : 'Snap-to-Solve Precision Camera'}</span>
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
              </h3>
              <p className="text-[10px] sm:text-[11px] text-[#9CA3AF]">
                {isAr
                  ? 'حرّك الإطار بإصبعك لتحديد السؤال بدقة'
                  : 'Drag corners with your finger to frame question'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Torch / Flashlight Toggle Button */}
            {!capturedImage && torchAvailable && (
              <button
                type="button"
                onClick={handleToggleTorch}
                title={torchOn ? (isAr ? 'إيقاف الفلاش' : 'Turn off flash') : isAr ? 'تشغيل الفلاش' : 'Turn on flash'}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 text-black shadow-[0_0_15px_rgba(251,191,36,0.6)]'
                    : 'bg-white/[0.08] text-[#9CA3AF] hover:text-white'
                }`}
              >
                {torchOn ? <Zap className="w-4 h-4 fill-current" /> : <ZapOff className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="p-2 rounded-xl text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewfinder / Preview Area with Interactive Touch Crop Box */}
        <div
          ref={containerRef}
          onClick={handleTapToFocus}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="relative flex-1 bg-black flex items-center justify-center overflow-hidden min-h-[360px] sm:min-h-[420px] touch-none cursor-crosshair"
        >
          {capturedImage ? (
            <div className="relative w-full h-full flex items-center justify-center p-2">
              <img
                ref={previewImgRef}
                src={capturedImage}
                alt="Captured homework"
                className="max-h-[58vh] w-auto max-w-full object-contain rounded-2xl border border-sky-400/30 shadow-2xl pointer-events-none"
              />
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={{
                  transform: `scale(${zoomLevel})`,
                  transformOrigin: 'center center',
                }}
                className="w-full h-full object-cover max-h-[58vh] transition-transform duration-150"
              />

              {/* Animated Tap-to-Focus Indicator */}
              {focusPoint && (
                <div
                  style={{
                    left: `${focusPoint.x - 24}px`,
                    top: `${focusPoint.y - 24}px`,
                  }}
                  className="pointer-events-none absolute w-12 h-12 border-2 border-sky-300 rounded-lg animate-ping"
                />
              )}

              {cameraError && (
                <div className="absolute inset-0 bg-black/90 p-6 flex flex-col items-center justify-center text-center gap-3 z-30">
                  <p className="text-xs text-rose-300 max-w-xs">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-2xl bg-white/[0.1] hover:bg-white/[0.2] text-xs font-semibold text-white border border-white/20 transition-all cursor-pointer flex items-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4 text-sky-300" />
                    <span>{isAr ? 'اختيار صورة من الجهاز' : 'Choose image file'}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* Interactive Touch Draggable & Resizable Selection Frame */}
          <div
            style={{
              left: `${cropBox.x}%`,
              top: `${cropBox.y}%`,
              width: `${cropBox.w}%`,
              height: `${cropBox.h}%`,
              touchAction: 'none',
            }}
            onPointerDown={handlePointerDown('move')}
            className="absolute border-2 border-sky-400 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.52)] cursor-move z-20 group"
          >
            {/* Center Drag Grip Hint */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40 group-hover:opacity-75 transition-opacity">
              <span className="px-2.5 py-1 rounded-full bg-black/60 text-[10px] text-sky-200 font-medium">
                {isAr ? 'اسحب للتحريك' : 'Drag to reposition'}
              </span>
            </div>

            {/* 4 Tactile Touch Corner Handles (touch-action: none) */}
            {/* NW */}
            <div
              onPointerDown={handlePointerDown('nw')}
              className="absolute -top-3.5 -left-3.5 w-7 h-7 rounded-full bg-sky-400 border-2 border-white shadow-lg cursor-nwse-resize flex items-center justify-center touch-none z-30 hover:scale-125 active:scale-130 transition-transform"
            >
              <div className="w-2 h-2 rounded-full bg-black/50" />
            </div>

            {/* NE */}
            <div
              onPointerDown={handlePointerDown('ne')}
              className="absolute -top-3.5 -right-3.5 w-7 h-7 rounded-full bg-sky-400 border-2 border-white shadow-lg cursor-nesw-resize flex items-center justify-center touch-none z-30 hover:scale-125 active:scale-130 transition-transform"
            >
              <div className="w-2 h-2 rounded-full bg-black/50" />
            </div>

            {/* SE */}
            <div
              onPointerDown={handlePointerDown('se')}
              className="absolute -bottom-3.5 -right-3.5 w-7 h-7 rounded-full bg-sky-400 border-2 border-white shadow-lg cursor-nwse-resize flex items-center justify-center touch-none z-30 hover:scale-125 active:scale-130 transition-transform"
            >
              <div className="w-2 h-2 rounded-full bg-black/50" />
            </div>

            {/* SW */}
            <div
              onPointerDown={handlePointerDown('sw')}
              className="absolute -bottom-3.5 -left-3.5 w-7 h-7 rounded-full bg-sky-400 border-2 border-white shadow-lg cursor-nesw-resize flex items-center justify-center touch-none z-30 hover:scale-125 active:scale-130 transition-transform"
            >
              <div className="w-2 h-2 rounded-full bg-black/50" />
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelect}
          />
        </div>

        {/* Live Zoom Controls Bar (1x to 3x) */}
        {!capturedImage && (
          <div className="px-4 py-2 border-t border-white/[0.06] bg-[#0B0D12]/90 flex items-center justify-between gap-3 text-xs text-[#9CA3AF]">
            <div className="flex items-center gap-1.5 shrink-0">
              <ZoomOut className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-[11px] font-semibold text-white tabular-nums">{zoomLevel.toFixed(1)}x</span>
            </div>

            <input
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoomLevel}
              onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
              aria-label={isAr ? 'تقريب الكاميرا' : 'Camera zoom'}
              className="flex-1 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer accent-sky-400"
            />

            <div className="flex items-center gap-1">
              {[1, 2, 3].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => handleZoomChange(z)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    Math.abs(zoomLevel - z) < 0.2
                      ? 'bg-sky-400 text-black'
                      : 'bg-white/[0.08] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {z}x
                </button>
              ))}
              <ZoomIn className="w-3.5 h-3.5 text-sky-400 ms-1" />
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="p-3.5 sm:p-4 border-t border-white/[0.08] flex items-center justify-between gap-3 bg-[#0B0D12]">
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
                onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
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
