import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { getAuthHeader } from '../lib/firebase';
import { hasArabicText } from '../lib/i18n';
import {
  dataUrlToBlobUrl,
  getSharedAudioContext,
  getSharedAudioElement,
  stopAllVoicePlayback,
  unlockVoiceAudio,
} from '../lib/voiceAudio';
import type { UILanguage, UserMemoryItem } from '../types/nova';

interface VoiceRoomOverlayProps {
  open: boolean;
  onClose: () => void;
  lang: UILanguage;
  model: string;
  memoryItems: UserMemoryItem[];
  onUserUtterance: (text: string) => void;
}

type VoicePhase = 'listening' | 'recording' | 'thinking' | 'speaking' | 'muted' | 'error';

interface VoiceTurn {
  role: 'user' | 'assistant';
  content: string;
}

function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#*_~>|]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function VoiceRoomOverlay({
  open,
  onClose,
  lang,
  model,
  memoryItems,
  onUserUtterance,
}: VoiceRoomOverlayProps) {
  const isArUI = lang === 'ar';
  const [phase, setPhase] = useState<VoicePhase>('listening');
  const [isMuted, setIsMuted] = useState(false);
  const [ttsMuted, setTtsMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);

  const openRef = useRef(open);
  const isMutedRef = useRef(isMuted);
  const ttsMutedRef = useRef(ttsMuted);
  const phaseRef = useRef<VoicePhase>(phase);
  const memoryRef = useRef<UserMemoryItem[]>(memoryItems);
  const historyRef = useRef<VoiceTurn[]>([]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastBlobUrlRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);
  const resumeTimerRef = useRef<number | null>(null);
  const endingRef = useRef(false);
  const isProcessingRef = useRef(false);

  openRef.current = open;
  isMutedRef.current = isMuted;
  ttsMutedRef.current = ttsMuted;
  phaseRef.current = phase;
  memoryRef.current = memoryItems;

  const revokeLastBlob = useCallback(() => {
    if (lastBlobUrlRef.current && lastBlobUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(lastBlobUrlRef.current);
    }
    lastBlobUrlRef.current = null;
  }, []);

  const clearTimers = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopAudio = useCallback(() => {
    clearTimers();
    stopAllVoicePlayback();
    const audio = getSharedAudioElement();
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, [clearTimers]);

  const scheduleListenResume = useCallback((delayMs = 400) => {
    if (!openRef.current || endingRef.current || isMutedRef.current) return;
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      isProcessingRef.current = false;
      startRealVoiceRecording();
    }, delayMs);
  }, []);

  const playBlobUrl = useCallback(
    async (blobUrl: string) => {
      const audio = getSharedAudioElement();
      if (!audio) throw new Error('Audio player unavailable');

      stopAllVoicePlayback();
      setPhase('speaking');
      setNeedsTapToPlay(false);
      audio.src = blobUrl;
      audio.volume = 1;
      audio.currentTime = 0;

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          resolve();
        };
        const fail = (err: unknown) => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          reject(err);
        };

        audio.onended = done;
        audio.onerror = () => fail(new Error('Audio element error'));

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((playErr: unknown) => {
            const errName = (playErr as Error)?.name || '';
            if (errName === 'NotAllowedError') {
              setNeedsTapToPlay(true);
            }
            fail(playErr);
          });
        }
      });

      scheduleListenResume(400);
    },
    [scheduleListenResume]
  );

  const sendAudioBlobToServer = useCallback(
    async (webmBlob: Blob) => {
      if (isProcessingRef.current || !openRef.current || endingRef.current) return;
      isProcessingRef.current = true;
      setPhase('thinking');
      setVoiceEngineLabel('');
      setNeedsTapToPlay(false);
      revokeLastBlob();

      try {
        const base64Audio = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const str = String(reader.result || '');
            const idx = str.indexOf(',');
            resolve(idx >= 0 ? str.slice(idx + 1) : str);
          };
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(webmBlob);
        });

        const authHeaders = await getAuthHeader();
        const res = await fetch('/api/voice-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            audioBase64: base64Audio,
            audioMimeType: webmBlob.type || 'audio/webm',
            model: model === 'gemini-4-neon' ? 'gemini-3.5-flash-lite' : model,
            userMemory: memoryRef.current.map((m) => m.text),
            history: historyRef.current.slice(-12),
          }),
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Voice chat HTTP ${res.status}`);
        }

        const payload = (await res.json()) as {
          userTranscript?: string;
          assistantReply?: string;
          audioDataUrl?: string;
        };

        const recognizedText = payload.userTranscript?.trim() || (isArUI ? 'سؤال صوتي' : 'Spoken query');
        const replyString = payload.assistantReply?.trim() || (isArUI ? 'أنا هنا للاستماع والمساعدة.' : 'I am listening and ready.');

        setTranscript(recognizedText);
        setReplyText(replyString);
        onUserUtterance(recognizedText);

        historyRef.current = [
          ...historyRef.current.slice(-12),
          { role: 'user', content: recognizedText },
          { role: 'assistant', content: replyString },
        ];

        if (payload.audioDataUrl && !ttsMutedRef.current) {
          revokeLastBlob();
          const blobUrl = dataUrlToBlobUrl(payload.audioDataUrl, 'audio/wav');
          lastBlobUrlRef.current = blobUrl;
          setVoiceEngineLabel(isArUI ? 'صوت Gemini الحقيقي' : 'Gemini Real Voice');
          await playBlobUrl(blobUrl);
        } else {
          scheduleListenResume(400);
        }
      } catch (err) {
        if (!openRef.current || endingRef.current) return;
        setPhase('error');
        setErrorMsg(err instanceof Error ? err.message : 'Voice pipeline error');
        scheduleListenResume(2800);
      }
    },
    [isArUI, model, onUserUtterance, playBlobUrl, revokeLastBlob, scheduleListenResume]
  );

  const startRealVoiceRecording = useCallback(() => {
    if (!openRef.current || endingRef.current || isMutedRef.current || isProcessingRef.current) {
      return;
    }

    const stream = recordStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) {
      setPhase('error');
      setErrorMsg(
        isArUI
          ? 'تعذّر الوصول إلى الميكروفون. يرجى السماح بالصلاحية.'
          : 'Microphone stream unavailable. Please allow permission.'
      );
      return;
    }

    try {
      audioChunksRef.current = [];
      const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? { mimeType: 'audio/webm;codecs=opus' }
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? { mimeType: 'audio/mp4' }
          : undefined;

      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        if (!openRef.current || endingRef.current || isProcessingRef.current) return;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 800) {
          void sendAudioBlobToServer(blob);
        } else if (!isProcessingRef.current) {
          scheduleListenResume(300);
        }
      };

      recorder.start(250);
      setPhase('recording');
      setErrorMsg('');

      // Voice activity detector / Silence auto-send timer (stops recording after 3.2s of speaking or silence pause)
      if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 3500);
    } catch (err) {
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'MediaRecorder failed');
    }
  }, [isArUI, scheduleListenResume, sendAudioBlobToServer]);

  // Boot microphone stream and audio context on open
  useEffect(() => {
    if (!open) return;
    endingRef.current = false;
    isProcessingRef.current = false;
    historyRef.current = [];
    setTranscript('');
    setReplyText('');
    setErrorMsg('');
    setVoiceEngineLabel('');
    setNeedsTapToPlay(false);
    setCallSeconds(0);
    setIsMuted(false);

    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const timerId = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);

    navigator.mediaDevices
      ?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      .then((stream) => {
        if (!openRef.current || endingRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        recordStreamRef.current = stream;

        const audioCtx = getSharedAudioContext();
        if (audioCtx) {
          if (audioCtx.state === 'suspended') {
            void audioCtx.resume().catch(() => undefined);
          }
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.82;
          source.connect(analyser);
          sourceNodeRef.current = source;
          analyserRef.current = analyser;
        }

        startRealVoiceRecording();
      })
      .catch((err) => {
        setPhase('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : isArUI
              ? 'يرجى السماح بصلاحية الميكروفون للتحدث.'
              : 'Please allow microphone access to speak.'
        );
      });

    return () => {
      endingRef.current = true;
      isProcessingRef.current = false;
      window.clearInterval(timerId);
      clearTimers();
      stopAudio();
      revokeLastBlob();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      mediaRecorderRef.current = null;
      sourceNodeRef.current?.disconnect();
      sourceNodeRef.current = null;
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      analyserRef.current = null;
    };
  }, [clearTimers, isArUI, revokeLastBlob, startRealVoiceRecording, stopAudio]);

  // 3D-style glowing energy orb reactive canvas loop
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    const freqData = new Uint8Array(64);
    let t = 0;

    const render = () => {
      t += 0.026;
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.min(window.innerWidth * 0.74, 340);
      if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      let targetEnergy = 0.16;
      const currentPhase = phaseRef.current;
      if ((currentPhase === 'recording' || currentPhase === 'listening') && analyserRef.current && !isMutedRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) sum += freqData[i];
        const avg = sum / freqData.length / 255;
        targetEnergy = 0.18 + Math.min(0.82, avg * 2.8);
      } else if (currentPhase === 'speaking') {
        targetEnergy = 0.5 + 0.3 * Math.sin(t * 7.8) * Math.sin(t * 3.1) + 0.14 * Math.sin(t * 13);
      } else if (currentPhase === 'thinking') {
        targetEnergy = 0.38 + 0.18 * Math.sin(t * 5.2);
      } else if (currentPhase === 'muted') {
        targetEnergy = 0.06;
      }

      levelRef.current += (targetEnergy - levelRef.current) * 0.16;
      const energy = levelRef.current;
      const cx = size / 2;
      const cy = size / 2;
      const baseR = size * 0.255 * (1 + energy * 0.22);

      const halo = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, baseR * 1.95);
      if (currentPhase === 'speaking') {
        halo.addColorStop(0, 'rgba(192, 132, 252, 0.58)');
        halo.addColorStop(0.45, 'rgba(56, 189, 248, 0.3)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      } else if (currentPhase === 'thinking') {
        halo.addColorStop(0, 'rgba(129, 140, 248, 0.62)');
        halo.addColorStop(0.45, 'rgba(168, 85, 247, 0.28)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      } else if (currentPhase === 'muted' || currentPhase === 'error') {
        halo.addColorStop(0, 'rgba(107, 114, 128, 0.25)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      } else {
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.54)');
        halo.addColorStop(0.5, 'rgba(99, 102, 241, 0.28)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.95, 0, Math.PI * 2);
      ctx.fill();

      for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        const points = 96;
        const speed = t * (1.2 + ring * 0.55) * (ring % 2 === 0 ? 1 : -1);
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const freqIdx = Math.floor(((i % points) / points) * 28);
          const audioBump =
            (currentPhase === 'recording' || currentPhase === 'listening') && analyserRef.current && !isMutedRef.current
              ? (freqData[freqIdx] / 255) * 22
              : 0;
          const wave =
            Math.sin(angle * (3 + ring) + speed) * (4 + energy * 14) +
            Math.cos(angle * (5 - ring) - speed * 1.4) * (2 + energy * 9) +
            audioBump * 0.55;
          const r = baseR + ring * 8 + wave;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        const strokeGrad = ctx.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
        if (ring === 0) {
          strokeGrad.addColorStop(0, 'rgba(56, 189, 248, 0.9)');
          strokeGrad.addColorStop(1, 'rgba(192, 132, 252, 0.85)');
        } else if (ring === 1) {
          strokeGrad.addColorStop(0, 'rgba(129, 140, 248, 0.65)');
          strokeGrad.addColorStop(1, 'rgba(56, 189, 248, 0.45)');
        } else {
          strokeGrad.addColorStop(0, 'rgba(192, 132, 252, 0.45)');
          strokeGrad.addColorStop(1, 'rgba(255, 255, 255, 0.22)');
        }
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = ring === 0 ? 2.4 : 1.4;
        ctx.stroke();
      }

      const sphereX = cx - baseR * 0.24 + Math.sin(t) * 6;
      const sphereY = cy - baseR * 0.26 + Math.cos(t * 0.9) * 5;
      const coreGrad = ctx.createRadialGradient(sphereX, sphereY, baseR * 0.08, cx, cy, baseR * 0.96);
      if (currentPhase === 'muted') {
        coreGrad.addColorStop(0, 'rgba(209, 213, 219, 0.4)');
        coreGrad.addColorStop(0.55, 'rgba(55, 65, 81, 0.72)');
        coreGrad.addColorStop(1, 'rgba(15, 18, 28, 0.95)');
      } else if (currentPhase === 'speaking') {
        coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
        coreGrad.addColorStop(0.28, 'rgba(192, 132, 252, 0.9)');
        coreGrad.addColorStop(0.68, 'rgba(56, 189, 248, 0.7)');
        coreGrad.addColorStop(1, 'rgba(30, 27, 75, 0.92)');
      } else {
        coreGrad.addColorStop(0, 'rgba(224, 242, 254, 0.92)');
        coreGrad.addColorStop(0.32, 'rgba(56, 189, 248, 0.85)');
        coreGrad.addColorStop(0.68, 'rgba(99, 102, 241, 0.78)');
        coreGrad.addColorStop(1, 'rgba(23, 20, 48, 0.92)');
      }
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.92, 0, Math.PI * 2);
      ctx.fill();

      const gloss = ctx.createRadialGradient(
        cx - baseR * 0.28,
        cy - baseR * 0.34,
        2,
        cx - baseR * 0.22,
        cy - baseR * 0.28,
        baseR * 0.52
      );
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gloss;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.9, 0, Math.PI * 2);
      ctx.fill();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [open]);

  if (!open) return null;

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleToggleMute = () => {
    unlockVoiceAudio();
    const next = !isMuted;
    setIsMuted(next);
    if (next) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      setPhase('muted');
    } else {
      isProcessingRef.current = false;
      startRealVoiceRecording();
    }
  };

  const handleInterruptOrb = () => {
    unlockVoiceAudio();
    if (phase === 'speaking' || phase === 'thinking') {
      stopAudio();
      isProcessingRef.current = false;
      startRealVoiceRecording();
    } else if (phase === 'recording' || phase === 'listening') {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
    } else {
      isProcessingRef.current = false;
      startRealVoiceRecording();
    }
  };

  const handleReplayReply = () => {
    if (!replyText.trim()) return;
    unlockVoiceAudio();
    setNeedsTapToPlay(false);

    if (lastBlobUrlRef.current) {
      void playBlobUrl(lastBlobUrlRef.current).catch(() => {
        // Fallback
      });
    }
  };

  const handleEndCall = () => {
    endingRef.current = true;
    isProcessingRef.current = false;
    stopAudio();
    revokeLastBlob();
    onClose();
  };

  const statusText =
    phase === 'recording'
      ? isArUI
        ? 'أستمع لصوتك الآن... تحدّث'
        : 'Listening to your voice...'
      : phase === 'thinking'
        ? isArUI
          ? 'GEMINI يفكر في الرد...'
          : 'Gemini is thinking...'
        : phase === 'speaking'
          ? isArUI
            ? 'يتحدث الآن (أو اضغط إعادة)'
            : 'Speaking (or tap replay)'
          : phase === 'muted'
            ? isArUI
              ? 'الميكروفون مكتوم'
              : 'Microphone muted'
            : isArUI
              ? 'تعذّر الاتصال الصوتي'
              : 'Voice issue';

  const phasePillClass =
    phase === 'speaking'
      ? 'border-purple-400/40 bg-purple-500/15 text-purple-200'
      : phase === 'thinking'
        ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
        : phase === 'recording'
          ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
          : 'border-white/15 bg-white/[0.06] text-[#9CA3AF]';

  return (
    <div
      dir={isArUI ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0B0D12] text-white overflow-hidden nova-fade-in"
    >
      {/* Animated Obsidian-Aurora Full-Screen Glow */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="aurora-mesh-a absolute -top-24 -start-24 w-[520px] h-[520px] rounded-full bg-indigo-600/25 blur-[130px]" />
        <div className="aurora-mesh-b absolute -bottom-24 -end-24 w-[560px] h-[560px] rounded-full bg-purple-600/25 blur-[140px]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] rounded-full bg-sky-500/12 blur-[120px]" />
      </div>

      {/* Header */}
      <div className="relative z-10 px-5 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-500/25 to-purple-500/25 border border-white/10 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-sky-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">
              {isArUI ? 'الغرفة الصوتية الحية (Gemini Real Audio)' : 'Live Voice Room (Gemini Real Audio)'}
            </h2>
            <p className="text-xs text-[#6B7280] tabular-nums">
              NOVA AI · {formatTimer(callSeconds)}
              {voiceEngineLabel ? ` · ${voiceEngineLabel}` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Center 3D Glowing Energy Orb & Live Captions */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center gap-4">
        <button
          type="button"
          onClick={handleInterruptOrb}
          aria-label={isArUI ? 'مقاطعة أو متابعة التحدث' : 'Interrupt or speak'}
          className="relative flex items-center justify-center cursor-pointer focus:outline-none"
        >
          <canvas ref={canvasRef} className="block" />
        </button>

        {/* Clear Visual Phase Pill */}
        <div
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-semibold tracking-wide transition-colors ${phasePillClass}`}
        >
          {phase === 'thinking' && (
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 nova-sparkle" />
              <Sparkles className="w-3 h-3 nova-sparkle" />
            </span>
          )}
          {phase === 'speaking' && <Volume2 className="w-3.5 h-3.5 animate-pulse" />}
          {phase === 'recording' && (
            <span className="w-2 h-2 rounded-full bg-sky-300 animate-ping" />
          )}
          <span>{statusText}</span>
        </div>

        <div className="space-y-3 max-w-xl min-h-[128px] px-2">
          {!transcript && !replyText && (
            <p className="text-xs sm:text-sm text-[#6B7280]">
              {isArUI
                ? 'تحدّث بحرية بصوتك وسيقوم Gemini بالرد الصوتي الحقيقي...'
                : 'Speak naturally into your microphone and Gemini will reply out loud...'}
            </p>
          )}

          {transcript && (
            <p
              dir={hasArabicText(transcript) ? 'rtl' : 'ltr'}
              className="text-base sm:text-lg text-sky-200 font-medium leading-relaxed"
            >
              <span className="text-[11px] text-[#6B7280] block mb-0.5">{isArUI ? 'أنت قلت:' : 'You said:'}</span>
              “{transcript}”
            </p>
          )}

          {replyText && (
            <div className="flex flex-col items-center gap-2.5">
              <p
                dir={hasArabicText(replyText) ? 'rtl' : 'ltr'}
                className="text-sm sm:text-base text-white leading-relaxed max-h-28 overflow-y-auto px-2 bg-white/[0.03] border border-white/[0.08] rounded-2xl py-2"
              >
                <span className="text-[11px] text-[#6B7280] block mb-0.5">{isArUI ? 'رد Gemini:' : 'Gemini reply:'}</span>
                {replyText}
              </p>

              {!ttsMuted && (
                <button
                  type="button"
                  onClick={handleReplayReply}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                    needsTapToPlay
                      ? 'bg-gradient-to-r from-sky-500 to-purple-500 text-white shadow-[0_0_20px_-4px_rgba(56,189,248,0.7)] animate-pulse'
                      : 'aurora-glass text-sky-200 hover:text-white'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{isArUI ? 'إشغال الصوت' : 'Replay Audio'}</span>
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-2xl px-4 py-2 inline-block">
              {errorMsg}
            </p>
          )}
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="relative z-10 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-4">
        <div className="flex items-center justify-center gap-4 sm:gap-5">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? (isArUI ? 'إلغاء الكتم' : 'Unmute mic') : isArUI ? 'كتم الميكروفون' : 'Mute mic'}
            className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
              isMuted
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : 'aurora-glass text-white hover:bg-white/[0.1]'
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            className="inline-flex items-center gap-2.5 px-7 h-14 rounded-full bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-sm font-semibold text-white shadow-[0_0_32px_-4px_rgba(239,68,68,0.65)] transition-all cursor-pointer"
          >
            <PhoneOff className="w-5 h-5" />
            <span>{isArUI ? 'إنهاء المكالمة' : 'End Call'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              unlockVoiceAudio();
              const next = !ttsMuted;
              setTtsMuted(next);
              if (next) {
                stopAudio();
                if (openRef.current && !isMutedRef.current && phaseRef.current === 'speaking') {
                  scheduleListenResume(280);
                }
              }
            }}
            aria-label={ttsMuted ? (isArUI ? 'تشغيل الصوت' : 'Unmute speaker') : isArUI ? 'كتم الصوت' : 'Mute speaker'}
            className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
              ttsMuted
                ? 'bg-white/[0.06] border-white/15 text-[#6B7280]'
                : 'aurora-glass text-white hover:bg-white/[0.1]'
            }`}
          >
            {ttsMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>

        {memoryItems.length > 0 && (
          <p className="text-[11px] text-[#6B7280]">
            {isArUI
              ? `متصل بالذاكرة الذكية (${memoryItems.length} معلومة محفوظة)`
              : `Connected to Smart Memory (${memoryItems.length} saved facts)`}
          </p>
        )}
      </div>
    </div>
  );
}
