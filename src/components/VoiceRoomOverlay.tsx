import { useCallback, useEffect, useRef, useState } from 'react';
import { Globe, Mic, MicOff, PhoneOff, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { getAuthHeader } from '../lib/firebase';
import { hasArabicText } from '../lib/i18n';
import type { UILanguage, UserMemoryItem } from '../types/nova';

interface VoiceRoomOverlayProps {
  open: boolean;
  onClose: () => void;
  lang: UILanguage;
  model: string;
  memoryItems: UserMemoryItem[];
  onUserUtterance: (text: string) => void;
}

type VoicePhase = 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';

interface VoiceTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface SpeechRecognitionAlt {
  transcript: string;
}
interface SpeechRecognitionRes {
  isFinal?: boolean;
  0: SpeechRecognitionAlt;
}
interface SpeechRecognitionEvt {
  results: ArrayLike<SpeechRecognitionRes>;
  resultIndex?: number;
}
interface SpeechRecognitionAPI {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((e: SpeechRecognitionEvt) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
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
  const [speechLang, setSpeechLang] = useState<'ar-EG' | 'en-US'>(isArUI ? 'ar-EG' : 'en-US');
  const [phase, setPhase] = useState<VoicePhase>('listening');
  const [isMuted, setIsMuted] = useState(false);
  const [ttsMuted, setTtsMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);

  const openRef = useRef(open);
  const isMutedRef = useRef(isMuted);
  const ttsMutedRef = useRef(ttsMuted);
  const speechLangRef = useRef(speechLang);
  const phaseRef = useRef<VoicePhase>(phase);
  const memoryRef = useRef<UserMemoryItem[]>(memoryItems);
  const historyRef = useRef<VoiceTurn[]>([]);
  const recognitionRef = useRef<SpeechRecognitionAPI | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);
  const resumeTimerRef = useRef<number | null>(null);
  const endingRef = useRef(false);

  openRef.current = open;
  isMutedRef.current = isMuted;
  ttsMutedRef.current = ttsMuted;
  speechLangRef.current = speechLang;
  phaseRef.current = phase;
  memoryRef.current = memoryItems;

  useEffect(() => {
    setSpeechLang(isArUI ? 'ar-EG' : 'en-US');
  }, [isArUI, open]);

  const clearResumeTimer = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  };

  const stopRecognition = useCallback(() => {
    clearResumeTimer();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort?.();
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
  }, []);

  const stopAudio = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const startListening = useCallback(() => {
    if (!openRef.current || endingRef.current || isMutedRef.current) return;
    stopRecognition();

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionAPI }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionAPI })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      setPhase('error');
      setErrorMsg(
        isArUI
          ? 'المتصفح لا يدعم التعرف الصوتي المستمر. جرّب Chrome أو Edge أو Safari.'
          : 'Continuous voice recognition is not supported in this browser. Try Chrome, Edge, or Safari.'
      );
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = speechLangRef.current;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex || 0; i < event.results.length; i++) {
        const chunk = event.results[i]?.[0]?.transcript || '';
        if (event.results[i]?.isFinal) {
          finalText += chunk + ' ';
        } else {
          interim += chunk;
        }
      }
      const display = (finalText + interim).trim();
      if (display) {
        setTranscript(display);
      }
    };

    rec.onerror = (evt) => {
      if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
        setPhase('error');
        setErrorMsg(
          isArUI
            ? 'يرجى السماح بصلاحية الميكروفون للتحدث في الغرفة الصوتية.'
            : 'Please allow microphone access to use the Live Voice Room.'
        );
        return;
      }
      // On harmless no-speech timeout, auto-resume cleanly inside onend
    };

    rec.onend = () => {
      recognitionRef.current = null;
      const utterance = finalText.trim();
      if (!openRef.current || endingRef.current || isMutedRef.current) return;

      if (utterance.length >= 2) {
        void handleUserTurn(utterance);
      } else if (phaseRef.current === 'listening') {
        resumeTimerRef.current = window.setTimeout(() => {
          startListening();
        }, 280);
      }
    };

    recognitionRef.current = rec;
    setPhase('listening');
    setErrorMsg('');
    try {
      rec.start();
    } catch {
      resumeTimerRef.current = window.setTimeout(() => startListening(), 450);
    }
  }, [isArUI, stopRecognition]);

  const speakAndResume = useCallback(
    (text: string) => {
      const clean = stripForSpeech(text);
      if (!clean || !openRef.current || endingRef.current) {
        if (openRef.current && !isMutedRef.current) startListening();
        return;
      }

      if (ttsMutedRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resumeTimerRef.current = window.setTimeout(() => startListening(), 800);
        return;
      }

      setPhase('speaking');
      window.speechSynthesis.cancel();

      const utter = new SpeechSynthesisUtterance(clean);
      const replyIsArabic = hasArabicText(clean);
      utter.lang = replyIsArabic ? 'ar-EG' : 'en-US';
      utter.rate = replyIsArabic ? 1.0 : 1.02;
      utter.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const targetPrefix = replyIsArabic ? 'ar' : 'en';
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix) && /google|natural|enhanced|samantha|maged|tarik|salma|laila/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
      if (preferredVoice) utter.voice = preferredVoice;

      utter.onend = () => {
        if (!openRef.current || endingRef.current) return;
        resumeTimerRef.current = window.setTimeout(() => startListening(), 320);
      };
      utter.onerror = () => {
        if (!openRef.current || endingRef.current) return;
        resumeTimerRef.current = window.setTimeout(() => startListening(), 420);
      };

      window.speechSynthesis.speak(utter);
    },
    [startListening]
  );

  const handleUserTurn = useCallback(
    async (utterance: string) => {
      stopRecognition();
      setPhase('thinking');
      setTranscript(utterance);
      setReplyText('');
      onUserUtterance(utterance);

      const nextHistory: VoiceTurn[] = [
        ...historyRef.current.slice(-12),
        { role: 'user', content: utterance },
      ];
      historyRef.current = nextHistory;

      const controller = new AbortController();
      abortRef.current = controller;

      let fullReply = '';
      try {
        const authHeaders = await getAuthHeader();
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            provider: 'gemini',
            model: model === 'gemini-4-neon' ? 'gemini-3.5-flash-lite' : model,
            thinkingLevel: 'minimal',
            voiceMode: true,
            userMemory: memoryRef.current.map((m) => m.text),
            messages: nextHistory,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || `HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const block of events) {
            let evtType = 'message';
            let dataLine = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) evtType = line.slice(6).trim();
              if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (!dataLine) continue;
            try {
              const parsed = JSON.parse(dataLine) as { text?: string; error?: string };
              if (evtType === 'delta' && parsed.text) {
                fullReply += parsed.text;
                setReplyText(fullReply);
              } else if (evtType === 'error') {
                throw new Error(parsed.error || 'Gemini error');
              }
            } catch (inner) {
              if (inner instanceof Error && evtType === 'error') throw inner;
            }
          }
        }

        if (fullReply.trim()) {
          historyRef.current = [
            ...historyRef.current,
            { role: 'assistant', content: fullReply.trim() },
          ];
          speakAndResume(fullReply.trim());
        } else {
          startListening();
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || !openRef.current || endingRef.current) {
          return;
        }
        setPhase('error');
        setErrorMsg(err instanceof Error ? err.message : 'Connection error');
        resumeTimerRef.current = window.setTimeout(() => {
          if (openRef.current && !isMutedRef.current) startListening();
        }, 2500);
      } finally {
        abortRef.current = null;
      }
    },
    [model, onUserUtterance, speakAndResume, startListening, stopRecognition]
  );

  // Set up mic analyser for real audio-reactive orb + call timer + auto-start loop
  useEffect(() => {
    if (!open) return;
    endingRef.current = false;
    historyRef.current = [];
    setTranscript('');
    setReplyText('');
    setErrorMsg('');
    setCallSeconds(0);
    setIsMuted(false);

    const timerId = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);

    // Pre-warm voices list
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }

    // Request mic stream for real frequency visualization
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => {
        if (!openRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        audioStreamRef.current = stream;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.82;
          source.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      })
      .catch(() => {
        // Recognition itself handles permission feedback gracefully
      });

    startListening();

    return () => {
      endingRef.current = true;
      window.clearInterval(timerId);
      stopRecognition();
      stopAudio();
      audioStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
      audioCtxRef.current?.close().catch(() => undefined);
      audioCtxRef.current = null;
      analyserRef.current = null;
    };
  }, [open]);

  // 3D-style glowing energy orb reactive canvas loop
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    const freqData = new Uint8Array(64);
    let t = 0;

    const render = () => {
      t += 0.025;
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.min(window.innerWidth * 0.78, 360);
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

      // Compute reactive energy level
      let targetEnergy = 0.14;
      const currentPhase = phaseRef.current;
      if (currentPhase === 'listening' && analyserRef.current && !isMutedRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) sum += freqData[i];
        const avg = sum / freqData.length / 255;
        targetEnergy = 0.16 + Math.min(0.84, avg * 2.6);
      } else if (currentPhase === 'speaking') {
        targetEnergy = 0.45 + 0.32 * Math.sin(t * 7.5) * Math.sin(t * 3.1) + 0.14 * Math.sin(t * 13);
      } else if (currentPhase === 'thinking') {
        targetEnergy = 0.36 + 0.18 * Math.sin(t * 5.2);
      } else if (currentPhase === 'muted') {
        targetEnergy = 0.06;
      }

      levelRef.current += (targetEnergy - levelRef.current) * 0.16;
      const energy = levelRef.current;
      const cx = size / 2;
      const cy = size / 2;
      const baseR = size * 0.255 * (1 + energy * 0.22);

      // Outer atmospheric halo
      const halo = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, baseR * 1.95);
      if (currentPhase === 'speaking') {
        halo.addColorStop(0, 'rgba(192, 132, 252, 0.55)');
        halo.addColorStop(0.45, 'rgba(56, 189, 248, 0.28)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      } else if (currentPhase === 'thinking') {
        halo.addColorStop(0, 'rgba(129, 140, 248, 0.6)');
        halo.addColorStop(0.45, 'rgba(168, 85, 247, 0.28)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      } else if (currentPhase === 'muted' || currentPhase === 'error') {
        halo.addColorStop(0, 'rgba(107, 114, 128, 0.25)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      } else {
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
        halo.addColorStop(0.5, 'rgba(99, 102, 241, 0.28)');
        halo.addColorStop(1, 'rgba(11, 13, 18, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.95, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic morphing plasma wave rings
      for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        const points = 96;
        const speed = t * (1.2 + ring * 0.55) * (ring % 2 === 0 ? 1 : -1);
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const freqIdx = Math.floor(((i % points) / points) * 28);
          const audioBump =
            currentPhase === 'listening' && analyserRef.current && !isMutedRef.current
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

      // 3D-shaded inner energy sphere
      const sphereX = cx - baseR * 0.24 + Math.sin(t) * 6;
      const sphereY = cy - baseR * 0.26 + Math.cos(t * 0.9) * 5;
      const coreGrad = ctx.createRadialGradient(sphereX, sphereY, baseR * 0.08, cx, cy, baseR * 0.96);
      if (currentPhase === 'muted') {
        coreGrad.addColorStop(0, 'rgba(209, 213, 219, 0.4)');
        coreGrad.addColorStop(0.55, 'rgba(55, 65, 81, 0.72)');
        coreGrad.addColorStop(1, 'rgba(15, 18, 28, 0.95)');
      } else if (currentPhase === 'speaking') {
        coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        coreGrad.addColorStop(0.28, 'rgba(192, 132, 252, 0.88)');
        coreGrad.addColorStop(0.68, 'rgba(56, 189, 248, 0.68)');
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

      // Inner specular glass highlight
      const gloss = ctx.createRadialGradient(
        cx - baseR * 0.28,
        cy - baseR * 0.34,
        2,
        cx - baseR * 0.22,
        cy - baseR * 0.28,
        baseR * 0.52
      );
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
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
    const next = !isMuted;
    setIsMuted(next);
    if (next) {
      stopRecognition();
      setPhase('muted');
    } else {
      startListening();
    }
  };

  const handleSwitchLang = () => {
    const nextLang = speechLang === 'ar-EG' ? 'en-US' : 'ar-EG';
    setSpeechLang(nextLang);
    speechLangRef.current = nextLang;
    if (!isMuted && phase === 'listening') {
      startListening();
    }
  };

  const handleInterruptOrb = () => {
    if (phase === 'speaking' || phase === 'thinking') {
      stopAudio();
      startListening();
    }
  };

  const handleEndCall = () => {
    endingRef.current = true;
    stopRecognition();
    stopAudio();
    onClose();
  };

  const statusText =
    phase === 'listening'
      ? isArUI
        ? 'أستمع إليك الآن...'
        : 'Listening to you...'
      : phase === 'thinking'
        ? isArUI
          ? 'NOVA يفكر...'
          : 'NOVA is thinking...'
        : phase === 'speaking'
          ? isArUI
            ? 'NOVA يتحدث... اضغط للمقاطعة'
            : 'NOVA is speaking... tap orb to interrupt'
          : phase === 'muted'
            ? isArUI
              ? 'الميكروفون مكتوم'
              : 'Microphone muted'
            : isArUI
              ? 'تعذّر الاتصال الصوتي'
              : 'Voice issue';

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
              {isArUI ? 'الغرفة الصوتية الحية' : 'Live Voice Room'}
            </h2>
            <p className="text-xs text-[#6B7280] tabular-nums">
              NOVA AI · {formatTimer(callSeconds)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSwitchLang}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full aurora-glass text-xs font-medium text-[#D1D5DB] hover:text-white transition-colors cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-sky-300" />
          <span>{speechLang === 'ar-EG' ? 'العربية' : 'English'}</span>
        </button>
      </div>

      {/* Center 3D Glowing Energy Orb & Live Captions */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center gap-5">
        <button
          type="button"
          onClick={handleInterruptOrb}
          aria-label={isArUI ? 'مقاطعة أو متابعة التحدث' : 'Interrupt or speak'}
          className="relative flex items-center justify-center cursor-pointer focus:outline-none"
        >
          <canvas ref={canvasRef} className="block" />
        </button>

        <div className="space-y-3 max-w-xl min-h-[112px]">
          <p className="inline-flex items-center gap-2 text-xs font-medium text-sky-200/90">
            {phase === 'thinking' && (
              <span className="inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-sky-300 nova-sparkle" />
                <Sparkles className="w-3 h-3 text-purple-300 nova-sparkle" />
              </span>
            )}
            <span>{statusText}</span>
          </p>

          {transcript && (
            <p
              dir={hasArabicText(transcript) ? 'rtl' : 'ltr'}
              className="text-base sm:text-lg text-white/95 font-medium leading-relaxed"
            >
              “{transcript}”
            </p>
          )}

          {replyText && (
            <p
              dir={hasArabicText(replyText) ? 'rtl' : 'ltr'}
              className="text-sm sm:text-base text-[#D1D5DB] leading-relaxed max-h-28 overflow-y-auto px-2"
            >
              {stripForSpeech(replyText)}
            </p>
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
              const next = !ttsMuted;
              setTtsMuted(next);
              if (next && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
                if (openRef.current && !isMutedRef.current && phaseRef.current === 'speaking') {
                  startListening();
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
