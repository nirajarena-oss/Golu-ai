import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ArrowLeft, Phone, PhoneOff, Mic, MicOff, Hand, Settings, AlertCircle } from 'lucide-react';
import { getIdToken } from '../lib/firebase';
import { useApp } from '../contexts/AppContext';
import { buildAssistantSystemPrompt, GEMINI_VOICE_OPTIONS, HERO_BACKDROP_URL } from '../types/app';
import { OrbAvatar } from './OrbAvatar';

type CallStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error';

function float32ToBase64Pcm16(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(new ArrayBuffer((len / 2) * 4));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export function LiveVoiceView() {
  const {
    profile,
    assistantName,
    memories,
    setAssistantState,
    setRoute,
    saveProfile,
    logActivity,
    autoStartLive,
    setAutoStartLive,
  } = useApp();
  const [status, setStatus] = useState<CallStatus>('idle');
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [userTranscript, setUserTranscript] = useState('');
  const [aiTranscript, setAiTranscript] = useState('');
  const [speaking, setSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const levelRef = useRef(0);
  const speakingRef = useRef(false);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  const stopAudioQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
    setSpeaking(false);
  }, []);

  const endCall = useCallback(() => {
    stopAudioQueue();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    setStatus('idle');
    setSpeaking(false);
    setMicLevel(0);
    levelRef.current = 0;
    setAssistantState('idle');
  }, [stopAudioQueue, setAssistantState]);

  useEffect(() => () => endCall(), [endCall]);

  // Waveform animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let phase = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const bars = 36;
      const gap = w / bars;
      const activeAmp = status === 'live' ? Math.max(0.08, speakingRef.current ? 0.65 : levelRef.current * 2.4) : 0.04;
      for (let i = 0; i < bars; i++) {
        const wave = Math.sin(phase + i * 0.42) * 0.5 + 0.5;
        const centerBias = 1 - Math.abs(i - bars / 2) / (bars / 2);
        const barH = Math.max(4, h * 0.85 * activeAmp * (0.25 + 0.75 * wave) * (0.4 + 0.6 * centerBias));
        ctx.fillStyle = speakingRef.current
          ? 'rgba(236, 72, 153, 0.85)'
          : status === 'live'
            ? 'rgba(168, 85, 247, 0.85)'
            : 'rgba(148, 163, 184, 0.35)';
        ctx.beginPath();
        ctx.roundRect(i * gap + gap * 0.25, (h - barH) / 2, gap * 0.5, barH, 3);
        ctx.fill();
      }
      phase += speakingRef.current ? 0.16 : 0.08;
      rafRef.current = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [status]);

  const playPcmChunk = (base64: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const float32 = base64Pcm16ToFloat32(base64);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.push(source);
    setSpeaking(true);
    setAssistantState('speaking');
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      if (activeSourcesRef.current.length === 0) {
        setSpeaking(false);
        setAssistantState('listening');
      }
    };
  };

  const startLive = useCallback(async () => {
    if (!profile) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone capture is not available in this browser or context. Open Golu AI over HTTPS to use your device microphone.');
      setStatus('error');
      return;
    }

    setErrorMsg('');
    setUserTranscript('');
    setAiTranscript('');
    setStatus('connecting');
    setAssistantState('thinking');

    try {
      // Request native device microphone immediately before awaiting auth token so gesture context is preserved
      const streamPromise = navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const [token, stream] = await Promise.all([getIdToken(), streamPromise]);
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await Promise.all([
        inputCtx.state === 'suspended' ? inputCtx.resume() : Promise.resolve(),
        outputCtx.state === 'suspended' ? outputCtx.resume() : Promise.resolve(),
      ]);
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      const systemInstruction = [
        buildAssistantSystemPrompt(profile, memories),
        'You are in a live, real-time spoken voice call. Keep replies warm, natural, conversational, and concise.',
        profile.liveInstructions || '',
      ]
        .filter(Boolean)
        .join('\n\n');

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            token,
            assistantName,
            voiceName: profile.geminiVoiceName || 'Zephyr',
            systemInstruction,
          }),
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          data?: string;
          text?: string;
          error?: string;
        };
        if (msg.type === 'ready') {
          setStatus('live');
          setAssistantState('listening');
          logActivity('Started Live Voice', 'voice', `Voice: ${profile.geminiVoiceName}`);

          const src = inputCtx.createMediaStreamSource(stream);
          const proc = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = proc;
          src.connect(proc);
          proc.connect(inputCtx.destination);
          proc.onaudioprocess = (ev) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const channel = ev.inputBuffer.getChannelData(0);
            let sum = 0;
            for (let i = 0; i < channel.length; i++) sum += channel[i] * channel[i];
            const rms = Math.sqrt(sum / channel.length);
            levelRef.current = rms;
            setMicLevel(Math.min(1, rms * 4));
            ws.send(JSON.stringify({ type: 'audio', data: float32ToBase64Pcm16(channel) }));
          };
        } else if (msg.type === 'audio' && msg.data) {
          playPcmChunk(msg.data);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          setUserTranscript(msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          setAiTranscript((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
        } else if (msg.type === 'turnComplete') {
          // Ready for next response
        } else if (msg.type === 'interrupted') {
          stopAudioQueue();
        } else if (msg.type === 'error') {
          setErrorMsg(msg.error || 'Live connection error.');
          setStatus('error');
          endCall();
        } else if (msg.type === 'closed') {
          if (wsRef.current) endCall();
        }
      };

      ws.onerror = () => {
        setErrorMsg('Live connection lost. Check your Gemini API key and network connection.');
        setStatus('error');
        endCall();
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Live Voice.';
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
        setErrorMsg('Microphone permission required. Allow microphone access in your browser settings.');
      } else {
        setErrorMsg(msg);
      }
      setStatus('error');
      endCall();
    }
  }, [profile, memories, assistantName, setAssistantState, logActivity, stopAudioQueue, endCall]);

  // Immediately trigger native device microphone when opened via Tap to Talk or center voice orb
  useEffect(() => {
    if (!autoStartLive || !profile || autoStartedRef.current) return;
    autoStartedRef.current = true;
    setAutoStartLive(false);
    void startLive();
  }, [autoStartLive, profile, setAutoStartLive, startLive]);

  return (
    <div className="relative rounded-3xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#080716] text-white min-h-[calc(100vh-150px)] md:min-h-[620px] flex flex-col justify-between p-6 sm:p-10">
      <img
        src={HERO_BACKDROP_URL}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-50 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#080716]/70 via-[#080716]/50 to-[#080716]/95 pointer-events-none"
      />

      {/* Top row */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              endCall();
              setRoute('home');
            }}
            aria-label="Back to Home"
            className="w-10 h-10 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-white flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-semibold truncate">{assistantName} Live</h1>
            <p className="text-xs text-slate-300 mt-0.5 truncate">
              {status === 'live'
                ? speaking
                  ? `${assistantName} is speaking`
                  : muted
                    ? 'Microphone muted'
                    : 'Listening via device microphone'
                : status === 'connecting'
                  ? 'Activating microphone & connecting…'
                  : status === 'error'
                    ? 'Microphone or connection failed'
                    : 'Tap Start Live to capture audio'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRoute('settings')}
          className="min-h-[40px] px-3 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Voice settings</span>
        </button>
      </div>

      {/* Center orb + waveform + transcripts */}
      <div className="relative z-10 flex flex-col items-center text-center my-8 space-y-6">
        <OrbAvatar
          avatarId={profile?.avatarId}
          orbStyle={profile?.orbStyle}
          assistantName={assistantName}
          state={status === 'live' ? (speaking ? 'speaking' : 'listening') : status === 'connecting' ? 'thinking' : 'idle'}
          size="xl"
        />

        <canvas
          ref={canvasRef}
          width={320}
          height={56}
          className="w-full max-w-xs h-14"
          aria-label="Audio waveform"
        />

        {errorMsg && (
          <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5 text-left">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <div>
              <div>{errorMsg}</div>
              <button
                type="button"
                onClick={() => setRoute('settings')}
                className="underline mt-1 text-rose-100"
              >
                Open Voice &amp; API Settings
              </button>
            </div>
          </div>
        )}

        {(userTranscript || aiTranscript) && (
          <div className="max-w-xl w-full space-y-2 text-sm">
            {userTranscript && (
              <p className="text-slate-300">
                <span className="text-slate-500 text-xs mr-2">You:</span>
                {userTranscript}
              </p>
            )}
            {aiTranscript && (
              <p className="text-white leading-relaxed">
                <span className="text-fuchsia-400 text-xs mr-2">{assistantName}:</span>
                {aiTranscript.slice(-380)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="relative z-10 flex flex-col items-center gap-4">
        <div className="flex flex-wrap items-center justify-center gap-3">
          {status === 'live' ? (
            <>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className={`min-h-[52px] min-w-[52px] px-4 rounded-2xl border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                  muted
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {muted ? 'Unmute' : 'Mute'}
              </button>

              <button
                type="button"
                onClick={stopAudioQueue}
                disabled={!speaking}
                className="min-h-[52px] px-4 rounded-2xl border border-white/15 bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-2 disabled:opacity-40"
              >
                <Hand className="w-4 h-4" />
                Interrupt
              </button>

              <button
                type="button"
                onClick={endCall}
                className="min-h-[52px] px-6 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
                End Call
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={startLive}
              disabled={status === 'connecting'}
              className="min-h-[54px] px-8 rounded-2xl text-white text-sm font-medium inline-flex items-center gap-2.5 shadow-lg disabled:opacity-60 transition-transform active:scale-[0.98]"
              style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
            >
              <Phone className="w-4 h-4" />
              {status === 'connecting' ? 'Connecting…' : 'Start Live'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-400">
          <label className="inline-flex items-center gap-2">
            <span>Voice:</span>
            <select
              value={profile?.geminiVoiceName || 'Zephyr'}
              onChange={(e) => saveProfile({ geminiVoiceName: e.target.value })}
              className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            >
              {GEMINI_VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <span className="tabular-nums">Mic level: {Math.round(micLevel * 100)}%</span>
        </div>
      </div>
    </div>
  );
}
