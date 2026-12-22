import { GoogleGenAI } from '@google/genai';

const USER_AGENT_HEADER = { 'User-Agent': 'aistudio-build' };

export const GEMINI_MODELS = {
  chatFast: 'gemini-helium',
  chatPro: 'gemini-4-neon',
  ttsLite: 'gemini-3.8-flash-lite-tts',
  ttsPro: 'gemini-3.8-flash-tts',
  transcribe: 'gemini-3.5-transcribe',
  live: 'gemini-4-live',
} as const;

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

// Primary Interactions API client
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: { headers: USER_AGENT_HEADER },
});

// Dedicated v1beta client for TTS & audio transcription
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: { headers: USER_AGENT_HEADER },
});

// Dedicated v1beta client for Gemini Live API (BidiGenerateContent)
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: { headers: USER_AGENT_HEADER },
});

export function extractGeminiErrorMessage(err: unknown): string {
  if (!err) return 'Unknown Gemini API error';
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return 'Gemini API key is missing or invalid. Please check GEMINI_API_KEY in Settings > Secrets.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return 'Gemini API quota exceeded. Please wait a moment or switch to a higher-tier key in Settings > Secrets.';
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return `Requested Gemini model was not found or unavailable: ${msg}`;
  }
  return msg;
}
