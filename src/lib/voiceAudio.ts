/**
 * Mobile & Desktop audio unlock and Blob conversion helpers.
 * Must be invoked synchronously inside a user tap/click handler so iOS Safari,
 * Android Chrome, and desktop browsers permit subsequent spoken AI playback.
 */

// 1-sample silent PCM WAV data URL for priming HTMLAudioElement safely
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;

export function getSharedAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
    sharedAudioEl.setAttribute('playsinline', 'true');
    sharedAudioEl.setAttribute('webkit-playsinline', 'true');
  }
  return sharedAudioEl;
}

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Converts a base64 audio data URL (e.g. data:audio/wav;base64,...) into a native
 * Blob object URL for maximum compatibility and instant replay on iOS Safari & Android.
 */
export function dataUrlToBlobUrl(dataUrl: string, fallbackMime = 'audio/wav'): string {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl;
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = /data:([^;]+)/i.exec(header);
  const mimeType = mimeMatch?.[1] || fallbackMime;

  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function unlockVoiceAudio(): void {
  if (typeof window === 'undefined') return;

  // 1) Unlock Web Speech Synthesis fallback (must be triggered directly from user gesture)
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.resume();
      const primer = new SpeechSynthesisUtterance('');
      primer.volume = 0;
      window.speechSynthesis.speak(primer);
      window.speechSynthesis.getVoices();
    }
  } catch {
    // Non-fatal on restricted browsers
  }

  // 2) Unlock Web Audio API AudioContext
  try {
    const ctx = getSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Non-fatal
  }

  // 3) Prime HTMLAudioElement so server-side Gemini TTS WAV playback works on iOS/Android
  try {
    const audio = getSharedAudioElement();
    if (audio) {
      audio.src = SILENT_WAV_DATA_URL;
      audio.volume = 0.01;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.volume = 1;
          })
          .catch(() => {
            audio.volume = 1;
          });
      } else {
        audio.volume = 1;
      }
    }
  } catch {
    // Non-fatal
  }
}

export function stopAllVoicePlayback(): void {
  if (typeof window === 'undefined') return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore
  }
  try {
    if (sharedAudioEl) {
      sharedAudioEl.pause();
      sharedAudioEl.currentTime = 0;
    }
  } catch {
    // Ignore
  }
}
