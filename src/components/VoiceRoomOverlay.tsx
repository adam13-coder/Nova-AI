import { useCallback, useEffect, useRef, useState } from 'react';
import { Globe, Mic, MicOff, PhoneOff, Sparkles, Volume2, VolumeX } from 'lucide-react';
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

type VoicePhase = 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';
type SpeechLocale = 'ar-EG' | 'ar-SA' | 'en-US';

const LOCALE_ORDER: SpeechLocale[] = ['ar-EG', 'ar-SA', 'en-US'];
const LOCALE_LABELS: Record<SpeechLocale, string> = {
  'ar-EG': 'مصر · AR',
  'ar-SA': 'السعودية · AR',
  'en-US': 'English · US',
};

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
  const [speechLocale, setSpeechLocale] = useState<SpeechLocale>(isArUI ? 'ar-EG' : 'en-US');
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
  const speechLocaleRef = useRef<SpeechLocale>(speechLocale);
  const phaseRef = useRef<VoicePhase>(phase);
  const memoryRef = useRef<UserMemoryItem[]>(memoryItems);
  const historyRef = useRef<VoiceTurn[]>([]);
  const recognitionRef = useRef<SpeechRecognitionAPI | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const lastBlobUrlRef = useRef<string | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);
  const resumeTimerRef = useRef<number | null>(null);
  const silenceSendTimerRef = useRef<number | null>(null);
  const synthKeepAliveRef = useRef<number | null>(null);
  const synthSafetyRef = useRef<number | null>(null);
  const endingRef = useRef(false);
  const processingTurnRef = useRef(false);

  openRef.current = open;
  isMutedRef.current = isMuted;
  ttsMutedRef.current = ttsMuted;
  speechLocaleRef.current = speechLocale;
  phaseRef.current = phase;
  memoryRef.current = memoryItems;

  useEffect(() => {
    if (open) {
      setSpeechLocale(isArUI ? 'ar-EG' : 'en-US');
    }
  }, [isArUI, open]);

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
    if (silenceSendTimerRef.current !== null) {
      window.clearTimeout(silenceSendTimerRef.current);
      silenceSendTimerRef.current = null;
    }
    if (synthKeepAliveRef.current !== null) {
      window.clearInterval(synthKeepAliveRef.current);
      synthKeepAliveRef.current = null;
    }
    if (synthSafetyRef.current !== null) {
      window.clearTimeout(synthSafetyRef.current);
      synthSafetyRef.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    if (silenceSendTimerRef.current !== null) {
      window.clearTimeout(silenceSendTimerRef.current);
      silenceSendTimerRef.current = null;
    }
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
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
  }, [clearTimers]);

  const scheduleListenResume = useCallback((delayMs = 340) => {
    if (!openRef.current || endingRef.current || isMutedRef.current) return;
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      processingTurnRef.current = false;
      startListeningRef.current();
    }, delayMs);
  }, []);

  const startListeningRef = useRef<() => void>(() => undefined);
  const handleUserTurnRef = useRef<(utterance: string) => Promise<void>>(async () => undefined);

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
              // Surface explicit 1-tap play button on strict mobile browsers
              setNeedsTapToPlay(true);
            }
            fail(playErr);
          });
        }
      });

      scheduleListenResume(340);
    },
    [scheduleListenResume]
  );

  const speakWithBrowserFallback = useCallback(
    (clean: string, replyIsArabic: boolean) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setNeedsTapToPlay(Boolean(lastBlobUrlRef.current));
        setErrorMsg(
          isArUI
            ? 'تعذّر تشغيل الصوت تلقائياً. اضغط إشغال الصوت لسماع الرد.'
            : 'Audio playback was blocked. Tap Play Audio to hear the reply.'
        );
        scheduleListenResume(1600);
        return;
      }

      setVoiceEngineLabel(isArUI ? 'صوت الجهاز' : 'Device Voice');
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
      } catch {
        // Ignore
      }

      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = replyIsArabic ? speechLocaleRef.current.startsWith('ar') ? speechLocaleRef.current : 'ar-EG' : 'en-US';
      utter.rate = replyIsArabic ? 0.98 : 1.0;
      utter.pitch = 1.0;
      utter.volume = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const targetPrefix = replyIsArabic ? 'ar' : 'en';
      const preferredVoice =
        voices.find(
          (v) =>
            v.lang.toLowerCase().startsWith(targetPrefix) &&
            /google|natural|enhanced|maged|tarik|salma|laila|samantha|aria/i.test(v.name)
        ) || voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
      if (preferredVoice) utter.voice = preferredVoice;

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (synthKeepAliveRef.current !== null) {
          window.clearInterval(synthKeepAliveRef.current);
          synthKeepAliveRef.current = null;
        }
        if (synthSafetyRef.current !== null) {
          window.clearTimeout(synthSafetyRef.current);
          synthSafetyRef.current = null;
        }
        scheduleListenResume(340);
      };

      utter.onend = finish;
      utter.onerror = finish;

      synthKeepAliveRef.current = window.setInterval(() => {
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch {
          // Ignore
        }
      }, 280);

      const estDurationMs = Math.min(28_000, Math.max(4500, clean.length * 95));
      synthSafetyRef.current = window.setTimeout(finish, estDurationMs);

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        finish();
      }
    },
    [isArUI, scheduleListenResume]
  );

  const speakAndResume = useCallback(
    async (text: string) => {
      const clean = stripForSpeech(text);
      if (!clean || !openRef.current || endingRef.current) {
        scheduleListenResume(320);
        return;
      }

      if (ttsMutedRef.current) {
        scheduleListenResume(800);
        return;
      }

      setPhase('speaking');
      setNeedsTapToPlay(false);
      const replyIsArabic = hasArabicText(clean);

      const ttsController = new AbortController();
      ttsAbortRef.current = ttsController;

      try {
        const authHeaders = await getAuthHeader();
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            text: clean.slice(0, 900),
            lang: replyIsArabic ? 'ar' : 'en',
            dialect: replyIsArabic
              ? speechLocaleRef.current === 'ar-SA'
                ? 'ar-SA'
                : 'ar-EG'
              : 'en-US',
            voice: 'Zephyr',
          }),
          signal: ttsController.signal,
        });

        if (!res.ok) {
          throw new Error(`TTS HTTP ${res.status}`);
        }

        const payload = (await res.json()) as { audioDataUrl?: string };
        if (!payload.audioDataUrl) {
          throw new Error('Empty TTS audio');
        }

        if (!openRef.current || endingRef.current || ttsMutedRef.current) {
          return;
        }

        // Convert to native Blob URL for rock-solid iOS Safari / Android playback & instant replay
        revokeLastBlob();
        const blobUrl = dataUrlToBlobUrl(payload.audioDataUrl, 'audio/wav');
        lastBlobUrlRef.current = blobUrl;

        setVoiceEngineLabel(isArUI ? 'صوت Gemini الطبيعي' : 'Gemini Natural Voice');
        await playBlobUrl(blobUrl);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || !openRef.current || endingRef.current) {
          return;
        }
        // If autoplay blocked, keep blob ready for 1-tap play and also try browser fallback
        if ((err as Error)?.name === 'NotAllowedError' && lastBlobUrlRef.current) {
          setNeedsTapToPlay(true);
          setPhase('listening');
          return;
        }
        speakWithBrowserFallback(clean, replyIsArabic);
      } finally {
        ttsAbortRef.current = null;
      }
    },
    [isArUI, playBlobUrl, revokeLastBlob, scheduleListenResume, speakWithBrowserFallback]
  );

  const startListening = useCallback(() => {
    if (!openRef.current || endingRef.current || isMutedRef.current || processingTurnRef.current) {
      return;
    }
    stopRecognition();

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionAPI })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionAPI })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      setPhase('error');
      setErrorMsg(
        isArUI
          ? 'المتصفح لا يدعم التعرف الصوتي المباشر. جرّب Chrome أو Edge أو Safari.'
          : 'Live voice recognition is not supported in this browser. Try Chrome, Edge, or Safari.'
      );
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = speechLocaleRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = '';
    let latestInterim = '';
    let dispatched = false;

    const dispatchUtterance = () => {
      if (dispatched || processingTurnRef.current) return;
      const text = (finalText || latestInterim).trim();
      if (text.length < 2) return;
      dispatched = true;
      if (silenceSendTimerRef.current !== null) {
        window.clearTimeout(silenceSendTimerRef.current);
        silenceSendTimerRef.current = null;
      }
      stopRecognition();
      void handleUserTurnRef.current(text);
    };

    rec.onresult = (event) => {
      let currentInterim = '';
      let currentFinal = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const chunk = res?.[0]?.transcript || '';
        if (res?.isFinal) {
          currentFinal += chunk + ' ';
        } else {
          currentInterim += chunk;
        }
      }
      if (currentFinal.trim()) finalText = currentFinal.trim();
      latestInterim = currentInterim.trim();

      const liveDisplay = (finalText + (latestInterim ? ' ' + latestInterim : '')).trim();
      if (liveDisplay) {
        setTranscript(liveDisplay);
        // Smart 1.35s pause detection: send automatically once the user pauses speaking!
        if (silenceSendTimerRef.current !== null) {
          window.clearTimeout(silenceSendTimerRef.current);
        }
        silenceSendTimerRef.current = window.setTimeout(dispatchUtterance, 1350);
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
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      if (silenceSendTimerRef.current !== null) {
        window.clearTimeout(silenceSendTimerRef.current);
        silenceSendTimerRef.current = null;
      }
      if (!openRef.current || endingRef.current || isMutedRef.current) return;

      const utterance = (finalText || latestInterim).trim();
      if (!dispatched && utterance.length >= 2 && !processingTurnRef.current) {
        dispatched = true;
        void handleUserTurnRef.current(utterance);
      } else if (!dispatched && phaseRef.current === 'listening' && !processingTurnRef.current) {
        resumeTimerRef.current = window.setTimeout(() => {
          startListeningRef.current();
        }, 300);
      }
    };

    recognitionRef.current = rec;
    setPhase('listening');
    setErrorMsg('');
    try {
      rec.start();
    } catch {
      resumeTimerRef.current = window.setTimeout(() => startListeningRef.current(), 480);
    }
  }, [isArUI, stopRecognition]);

  const handleUserTurn = useCallback(
    async (utterance: string) => {
      processingTurnRef.current = true;
      stopRecognition();
      setPhase('thinking');
      setTranscript(utterance);
      setReplyText('');
      setVoiceEngineLabel('');
      setNeedsTapToPlay(false);
      revokeLastBlob();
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
                setReplyText(stripForSpeech(fullReply));
              } else if (evtType === 'error') {
                throw new Error(parsed.error || 'Gemini error');
              }
            } catch (inner) {
              if (inner instanceof Error && evtType === 'error') throw inner;
            }
          }
        }

        const cleanReply = stripForSpeech(fullReply);
        if (cleanReply) {
          historyRef.current = [
            ...historyRef.current,
            { role: 'assistant', content: cleanReply },
          ];
          setReplyText(cleanReply);
          await speakAndResume(cleanReply);
        } else {
          scheduleListenResume(320);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || !openRef.current || endingRef.current) {
          return;
        }
        setPhase('error');
        setErrorMsg(err instanceof Error ? err.message : 'Connection error');
        scheduleListenResume(2600);
      } finally {
        abortRef.current = null;
      }
    },
    [model, onUserUtterance, revokeLastBlob, scheduleListenResume, speakAndResume, stopRecognition]
  );

  startListeningRef.current = startListening;
  handleUserTurnRef.current = handleUserTurn;

  // Boot voice loop + gentle mic frequency analyser on open
  useEffect(() => {
    if (!open) return;
    endingRef.current = false;
    processingTurnRef.current = false;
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

    startListeningRef.current();

    const analyserTimer = window.setTimeout(() => {
      if (!openRef.current || endingRef.current) return;
      navigator.mediaDevices
        ?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        .then((stream) => {
          if (!openRef.current || endingRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          audioStreamRef.current = stream;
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
        })
        .catch(() => {
          // Non-fatal: orb animates smoothly from conversation state
        });
    }, 450);

    return () => {
      endingRef.current = true;
      processingTurnRef.current = false;
      window.clearInterval(timerId);
      window.clearTimeout(analyserTimer);
      stopRecognition();
      stopAudio();
      revokeLastBlob();
      sourceNodeRef.current?.disconnect();
      sourceNodeRef.current = null;
      audioStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
      analyserRef.current = null;
    };
  }, [open, revokeLastBlob, stopAudio, stopRecognition]);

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
      if (currentPhase === 'listening' && analyserRef.current && !isMutedRef.current) {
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
      stopRecognition();
      setPhase('muted');
    } else {
      processingTurnRef.current = false;
      startListeningRef.current();
    }
  };

  const handleCycleLocale = () => {
    unlockVoiceAudio();
    const nextIdx = (LOCALE_ORDER.indexOf(speechLocale) + 1) % LOCALE_ORDER.length;
    const nextLocale = LOCALE_ORDER[nextIdx];
    setSpeechLocale(nextLocale);
    speechLocaleRef.current = nextLocale;
    if (!isMuted && phase === 'listening') {
      startListeningRef.current();
    }
  };

  const handleInterruptOrb = () => {
    unlockVoiceAudio();
    if (phase === 'speaking' || phase === 'thinking') {
      stopAudio();
      processingTurnRef.current = false;
      startListeningRef.current();
    } else if (phase === 'error' || phase === 'listening') {
      processingTurnRef.current = false;
      startListeningRef.current();
    }
  };

  const handleReplayReply = () => {
    if (!replyText.trim()) return;
    unlockVoiceAudio();
    stopRecognition();
    processingTurnRef.current = true;
    setNeedsTapToPlay(false);

    if (lastBlobUrlRef.current) {
      void playBlobUrl(lastBlobUrlRef.current).catch(() => {
        speakWithBrowserFallback(replyText, hasArabicText(replyText));
      });
      return;
    }
    void speakAndResume(replyText);
  };

  const handleEndCall = () => {
    endingRef.current = true;
    processingTurnRef.current = false;
    stopRecognition();
    stopAudio();
    revokeLastBlob();
    onClose();
  };

  const statusText =
    phase === 'listening'
      ? isArUI
        ? 'أستمع إليك...'
        : 'Listening...'
      : phase === 'thinking'
        ? isArUI
          ? 'جاري التفكير...'
          : 'Thinking...'
        : phase === 'speaking'
          ? isArUI
            ? 'يتحدث الآن'
            : 'Speaking...'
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
        : phase === 'listening'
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
              {isArUI ? 'الغرفة الصوتية الحية' : 'Live Voice Room'}
            </h2>
            <p className="text-xs text-[#6B7280] tabular-nums">
              NOVA AI · {formatTimer(callSeconds)}
              {voiceEngineLabel ? ` · ${voiceEngineLabel}` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCycleLocale}
          title={isArUI ? 'تبديل لهجة/لغة الاستماع' : 'Switch listening language/dialect'}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full aurora-glass text-xs font-medium text-[#D1D5DB] hover:text-white transition-colors cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-sky-300" />
          <span>{LOCALE_LABELS[speechLocale]}</span>
        </button>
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
          {phase === 'listening' && (
            <span className="w-2 h-2 rounded-full bg-sky-300 animate-ping" />
          )}
          <span>{statusText}</span>
        </div>

        <div className="space-y-3 max-w-xl min-h-[116px] px-2">
          {!transcript && !replyText && (
            <p className="text-xs sm:text-sm text-[#6B7280]">
              {isArUI
                ? 'تحدّث بحرية — مثلاً: «من هو مؤسس نوفا؟» أو «اسمي آدم»'
                : 'Speak naturally — try: “Who founded NOVA?” or “My name is Adam”'}
            </p>
          )}

          {transcript && (
            <p
              dir={hasArabicText(transcript) ? 'rtl' : 'ltr'}
              className="text-base sm:text-lg text-white font-medium leading-relaxed"
            >
              “{transcript}”
            </p>
          )}

          {replyText && (
            <div className="flex flex-col items-center gap-2.5">
              <p
                dir={hasArabicText(replyText) ? 'rtl' : 'ltr'}
                className="text-sm sm:text-base text-[#D1D5DB] leading-relaxed max-h-28 overflow-y-auto px-2"
              >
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
