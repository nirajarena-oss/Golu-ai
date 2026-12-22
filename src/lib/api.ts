import { getIdToken } from './firebase';

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getIdToken();
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string }).error || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function apiStreamChat(
  body: Record<string, unknown>,
  signal: AbortSignal,
  handlers: {
    onDelta: (text: string, meta?: { provider?: string; model?: string }) => void;
    onStatus?: (message: string) => void;
    onDone: (meta: { provider?: string; model?: string; sources?: Array<{ url: string; title?: string }> }) => void;
    onError: (message: string) => void;
  },
) {
  const token = await getIdToken();
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    handlers.onError((data as { error?: string }).error || `Stream failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';
    for (const chunk of chunks) {
      const line = chunk.trim();
      if (!line.startsWith('data:')) continue;
      try {
        const event = JSON.parse(line.slice(5).trim()) as {
          type: string;
          text?: string;
          message?: string;
          error?: string;
          provider?: string;
          model?: string;
          sources?: Array<{ url: string; title?: string }>;
        };
        if (event.type === 'delta' && event.text) {
          handlers.onDelta(event.text, { provider: event.provider, model: event.model });
        } else if (event.type === 'status' && event.message) {
          handlers.onStatus?.(event.message);
        } else if (event.type === 'done') {
          handlers.onDone({
            provider: event.provider,
            model: event.model,
            sources: event.sources,
          });
        } else if (event.type === 'error') {
          handlers.onError(event.error || 'Unknown streaming error');
        }
      } catch {
        // Ignore malformed partial chunk
      }
    }
  }
}

let activeAudio: HTMLAudioElement | null = null;

export function stopSpeaking() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakText(
  text: string,
  opts: {
    provider: 'gemini' | 'elevenlabs' | 'browser';
    voiceName?: string;
    voiceId?: string;
    modelId?: string;
    language?: string;
    stability?: number;
    similarity?: number;
    style?: number;
    speed?: number;
    volume?: number;
  },
): Promise<void> {
  stopSpeaking();
  const cleanText = text.replace(/```[\s\S]*?```/g, 'Code block omitted.').replace(/[#*_`>]/g, '').trim();
  if (!cleanText) return;

  if (opts.provider === 'browser') {
    if (!('speechSynthesis' in window)) {
      throw new Error('Browser Speech Synthesis is not supported on this device.');
    }
    return new Promise((resolve) => {
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.rate = opts.speed ?? 1;
      utter.volume = opts.volume ?? 0.9;
      utter.lang = opts.language === 'hi' ? 'hi-IN' : 'en-US';
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    });
  }

  const token = await getIdToken();
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: cleanText.slice(0, 2800),
      provider: opts.provider,
      voiceName: opts.voiceName,
      voiceId: opts.voiceId,
      modelId: opts.modelId,
      language: opts.language,
      stability: opts.stability,
      similarity: opts.similarity,
      style: opts.style,
      speed: opts.speed,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `Voice synthesis failed (${res.status})`);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.volume = opts.volume ?? 0.9;
  audio.playbackRate = opts.provider === 'gemini' ? opts.speed ?? 1 : 1;
  activeAudio = audio;
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => {
      URL.revokeObjectURL(url);
      if (activeAudio === audio) activeAudio = null;
      resolve();
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      if (activeAudio === audio) activeAudio = null;
      reject(new Error('Audio playback failed in browser.'));
    };
    audio.play().catch(reject);
  });
}

// Safe Android WebView Bridge interface for native device control
export interface NativeDeviceStatus {
  platform: 'android';
  batteryPercent: number;
  isCharging: boolean;
  networkConnected: boolean;
  torchOn: boolean;
  mediaVolumePercent: number;
  androidVersion: string;
}

declare global {
  interface Window {
    GoluNativeBridge?: {
      executeAction?: (payloadJson: string) => string;
      getDeviceStatus?: () => string;
    };
    YesminNativeBridge?: {
      executeAction?: (payloadJson: string) => string;
    };
  }
}

export interface BridgeActionPayload {
  type:
    | 'OPEN_URL'
    | 'OPEN_APP'
    | 'SEARCH_WEB'
    | 'CREATE_FILE'
    | 'READ_FILE'
    | 'RUN_CODE'
    | 'SEND_NOTIFICATION'
    | 'CALCULATE'
    | 'OPEN_DEVICE_SETTING'
    | 'TOGGLE_TORCH'
    | 'SET_VOLUME'
    | 'SET_ALARM'
    | 'SHARE_TEXT'
    | 'OPEN_DIALER';
  label: string;
  url?: string;
  androidPackage?: string;
  query?: string;
  setting?: 'wifi' | 'bluetooth' | 'display' | 'sound' | 'battery' | 'settings' | 'accessibility';
  enabled?: boolean;
  volumePercent?: number;
  stream?: 'media' | 'ring' | 'alarm';
  hour?: number;
  minute?: number;
  message?: string;
  phoneNumber?: string;
}

function getBridge() {
  if (typeof window === 'undefined') return null;
  if (typeof window.GoluNativeBridge?.executeAction === 'function') {
    return window.GoluNativeBridge;
  }
  if (typeof window.YesminNativeBridge?.executeAction === 'function') {
    return window.YesminNativeBridge;
  }
  return null;
}

export function isAndroidBridgeAvailable(): boolean {
  return getBridge() !== null;
}

export function getNativeDeviceStatus(): NativeDeviceStatus | null {
  if (typeof window === 'undefined') return null;
  if (typeof window.GoluNativeBridge?.getDeviceStatus !== 'function') return null;
  try {
    const raw = window.GoluNativeBridge.getDeviceStatus();
    return JSON.parse(raw) as NativeDeviceStatus;
  } catch {
    return null;
  }
}

export function executeNativeOrWebAction(action: BridgeActionPayload): {
  mode: 'android-bridge' | 'browser' | 'unsupported';
  message: string;
} {
  const bridge = getBridge();
  if (bridge?.executeAction) {
    try {
      const res = bridge.executeAction(JSON.stringify(action));
      return { mode: 'android-bridge', message: res || `Dispatched ${action.label} to Golu AI Android.` };
    } catch (err) {
      return {
        mode: 'unsupported',
        message: err instanceof Error ? err.message : 'Android bridge execution failed.',
      };
    }
  }

  if (action.url && /^https?:\/\//i.test(action.url)) {
    const a = document.createElement('a');
    a.href = action.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { mode: 'browser', message: `Opened ${action.label} in a new browser tab.` };
  }

  if (action.type === 'SHARE_TEXT' && action.message && typeof navigator.share === 'function') {
    navigator.share({ text: action.message }).catch(() => {});
    return { mode: 'browser', message: 'Opened browser share sheet.' };
  }

  if (action.type === 'OPEN_DIALER' && action.phoneNumber) {
    const sanitized = action.phoneNumber.replace(/[^0-9+*#]/g, '');
    if (sanitized) {
      window.location.href = `tel:${sanitized}`;
      return { mode: 'browser', message: `Opening dialer for ${sanitized}.` };
    }
  }

  if (action.androidPackage || action.type === 'TOGGLE_TORCH' || action.type === 'SET_VOLUME' || action.type === 'OPEN_DEVICE_SETTING' || action.type === 'SET_ALARM') {
    return {
      mode: 'unsupported',
      message: `${action.label} runs natively inside the Golu AI Android APK. Download the Android project below to build and install the APK.`,
    };
  }

  return { mode: 'unsupported', message: 'Action requires the Golu AI Android APK bridge.' };
}

export async function downloadAuthorizedZip(endpoint: string, filename: string): Promise<void> {
  const token = await getIdToken();
  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

