// Session token is held strictly in JS memory (never localStorage or sessionStorage)
let memoryToken: string | null = null;

const API_ORIGIN_STORAGE_KEY = 'relay_api_origin';

export function sanitizeHttpOrigin(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  let trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
    const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(trimmed);
    trimmed = `${isLocal ? 'http://' : 'https://'}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getApiOrigin(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = sanitizeHttpOrigin(window.sessionStorage.getItem(API_ORIGIN_STORAGE_KEY));
      if (saved) return saved;
    } catch {}
  }
  const envUrl = sanitizeHttpOrigin((import.meta as any).env?.VITE_API_URL);
  return envUrl;
}

export function setCustomApiOrigin(raw: string | null): string {
  const clean = sanitizeHttpOrigin(raw);
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        window.sessionStorage.setItem(API_ORIGIN_STORAGE_KEY, clean);
      } else {
        window.sessionStorage.removeItem(API_ORIGIN_STORAGE_KEY);
      }
    } catch {}
  }
  return clean;
}

export function buildApiUrl(path: string): string {
  const origin = getApiOrigin();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return origin ? `${origin}/api${normalizedPath}` : `/api${normalizedPath}`;
}

export function getWsUrl(): string {
  const origin = getApiOrigin();
  if (origin) {
    const parsed = new URL(origin);
    const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${parsed.host}/ws`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function setMemoryToken(token: string | null) {
  memoryToken = token;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'RelayClient',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  let res: Response;
  try {
    res = await fetch(buildApiUrl(path), {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    const err: any = new Error(
      'Unable to reach the Relay backend server. Ensure the Node server is running or connect a backend URL.'
    );
    err.status = 0;
    err.isBackendOffline = true;
    throw err;
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const isHtml = contentType.includes('text/html');
    const err: any = new Error(
      isHtml || res.status === 404 || res.status === 405
        ? 'This host is serving a static webpage (HTML) instead of the Relay Node API server. Static hosts like GitHub Pages cannot run the backend directly — host the app on a Node server (such as Render, Railway, or Docker) or enter your running Relay backend URL below.'
        : `Unexpected server response (${res.status}).`
    );
    err.status = res.status;
    err.isBackendOffline = true;
    throw err;
  }

  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') {
    const err: any = new Error(`Invalid response from server (${res.status}).`);
    err.status = res.status;
    err.isBackendOffline = true;
    throw err;
  }

  if (!res.ok) {
    const err: any = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export async function uploadFile(file: File): Promise<{ name: string; url: string; mime: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  const res = await api<{ file: { name: string; url: string; mime: string; size: number } }>('/upload', {
    method: 'POST',
    body: form,
  });
  return res.file;
}

// Zero-dependency Web Audio synthesizer for Relay Boost soundboard & notification chimes
let sharedAudioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (Ctx) sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

const activeOscillators = new Set<AudioScheduledSourceNode>();
const activeAudioEls = new Set<HTMLAudioElement>();
const activeRingtoneCleanups = new Set<() => void>();

export function stopAllRingtones() {
  for (const fn of Array.from(activeRingtoneCleanups)) {
    try {
      fn();
    } catch {}
  }
  activeRingtoneCleanups.clear();
}

export function stopAllSounds() {
  stopAllRingtones();
  for (const node of activeOscillators) {
    try {
      node.stop();
    } catch {}
  }
  activeOscillators.clear();
  for (const el of activeAudioEls) {
    try {
      el.pause();
      el.currentTime = 0;
    } catch {}
  }
  activeAudioEls.clear();
}

export function startIncomingRingtone(volume = 0.22): () => void {
  stopAllRingtones();
  let stopped = false;

  const playBurst = () => {
    if (stopped) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const safeVol = Math.min(0.6, Math.max(0.02, volume));

    const tone = (freq: number, startOffset: number, dur: number, type: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(safeVol, now + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      activeOscillators.add(osc);
      osc.onended = () => activeOscillators.delete(osc);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.03);
    };

    // Melodic double-chime ringtone pattern
    tone(523.25, 0.0, 0.2, 'triangle');
    tone(659.25, 0.14, 0.2, 'triangle');
    tone(783.99, 0.28, 0.3, 'sine');
    tone(659.25, 0.72, 0.18, 'triangle');
    tone(783.99, 0.86, 0.34, 'sine');
  };

  playBurst();
  const timer = window.setInterval(playBurst, 2400);

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    activeRingtoneCleanups.delete(cleanup);
  };
  activeRingtoneCleanups.add(cleanup);
  return cleanup;
}

export function startOutgoingRingtone(volume = 0.13): () => void {
  stopAllRingtones();
  let stopped = false;

  const playPulse = () => {
    if (stopped) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const safeVol = Math.min(0.45, Math.max(0.02, volume));

    for (const freq of [440, 480]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(safeVol, now + 0.04);
      gain.gain.setValueAtTime(safeVol, now + 0.72);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      activeOscillators.add(osc);
      osc.onended = () => activeOscillators.delete(osc);
      osc.start(now);
      osc.stop(now + 0.9);
    }
  };

  playPulse();
  const timer = window.setInterval(playPulse, 3000);

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    activeRingtoneCleanups.delete(cleanup);
  };
  activeRingtoneCleanups.add(cleanup);
  return cleanup;
}

export function playSynthSound(preset: string, volume = 0.25) {
  const safeVol = Math.min(1, Math.max(0.01, volume));
  if (preset.startsWith('/api/uploads/') || preset.startsWith('http')) {
    const audio = new Audio(preset);
    audio.volume = safeVol;
    activeAudioEls.add(audio);
    audio.onended = () => activeAudioEls.delete(audio);
    audio.play().catch(() => {});
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const playTone = (freq: number, start: number, dur: number, type: OscillatorType = 'sine', endFreq?: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + dur);
    }
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(safeVol, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    activeOscillators.add(osc);
    osc.onended = () => activeOscillators.delete(osc);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  };

  const playNoiseBurst = (start: number, dur: number, gainScale = 0.5) => {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(safeVol * gainScale, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    activeOscillators.add(src);
    src.onended = () => activeOscillators.delete(src);
    src.start(start);
    src.stop(start + dur + 0.02);
  };

  switch (preset) {
    case 'synth:radar':
      playTone(587.33, now, 0.16, 'sine');
      playTone(880, now + 0.12, 0.28, 'sine');
      break;
    case 'synth:chord':
      playTone(440, now, 0.45, 'triangle');
      playTone(554.37, now + 0.04, 0.45, 'triangle');
      playTone(659.25, now + 0.08, 0.5, 'triangle');
      break;
    case 'synth:bell':
      playTone(1046.5, now, 0.32, 'sine');
      playTone(1318.5, now + 0.08, 0.42, 'sine');
      break;
    case 'synth:applause':
      for (let i = 0; i < 6; i++) {
        playNoiseBurst(now + i * 0.09, 0.11, 0.55);
      }
      break;
    case 'synth:wow':
      playTone(320, now, 0.28, 'triangle', 640);
      playTone(480, now + 0.18, 0.32, 'sine', 720);
      break;
    case 'synth:rimshot':
      playTone(180, now, 0.08, 'triangle', 95);
      playNoiseBurst(now + 0.09, 0.09, 0.7);
      playTone(220, now + 0.22, 0.07, 'triangle', 110);
      playNoiseBurst(now + 0.24, 0.22, 0.85);
      break;
    case 'synth:boing':
      playTone(220, now, 0.42, 'sine', 620);
      break;
    case 'synth:levelup':
      playTone(523.25, now, 0.11, 'square');
      playTone(659.25, now + 0.09, 0.11, 'square');
      playTone(783.99, now + 0.18, 0.12, 'square');
      playTone(1046.5, now + 0.27, 0.3, 'square');
      break;
    case 'synth:coin':
      playTone(987.77, now, 0.08, 'square');
      playTone(1318.5, now + 0.08, 0.25, 'square');
      break;
    case 'synth:airhorn':
      playTone(349.23, now, 0.55, 'sawtooth');
      playTone(440, now, 0.55, 'sawtooth');
      break;
    case 'synth:siren':
      playTone(620, now, 0.24, 'sawtooth', 940);
      playTone(940, now + 0.24, 0.28, 'sawtooth', 620);
      break;
    case 'synth:piano':
      playTone(261.63, now, 0.24, 'triangle');
      playTone(329.63, now + 0.12, 0.24, 'triangle');
      playTone(392.0, now + 0.24, 0.3, 'triangle');
      playTone(523.25, now + 0.36, 0.42, 'triangle');
      break;
    case 'synth:laser':
      playTone(1200, now, 0.22, 'sawtooth', 160);
      break;
    case 'synth:warp':
      playTone(140, now, 0.48, 'sine', 920);
      playTone(210, now + 0.05, 0.46, 'triangle', 1240);
      break;
    case 'synth:fanfare':
      playTone(523.25, now, 0.13, 'sawtooth');
      playTone(523.25, now + 0.14, 0.13, 'sawtooth');
      playTone(523.25, now + 0.28, 0.13, 'sawtooth');
      playTone(698.46, now + 0.42, 0.48, 'sawtooth');
      break;
    case 'synth:confetti':
      playNoiseBurst(now, 0.18, 0.65);
      playTone(880, now + 0.05, 0.18, 'triangle');
      playTone(1174.66, now + 0.14, 0.22, 'triangle');
      break;
    case 'synth:rain':
      playNoiseBurst(now, 1.1, 0.35);
      break;
    case 'synth:wind':
      playTone(190, now, 0.9, 'sine', 240);
      playNoiseBurst(now, 0.95, 0.25);
      break;
    case 'notify':
      playTone(740, now, 0.12, 'sine');
      playTone(987.77, now + 0.09, 0.2, 'sine');
      break;
    default:
      playTone(659.25, now, 0.14, 'sine');
      playTone(987.77, now + 0.07, 0.26, 'sine');
      break;
  }
}
