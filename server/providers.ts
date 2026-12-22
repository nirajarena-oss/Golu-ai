import { URL } from 'url';

const BLOCKED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '169.254.169.254',
  'metadata.google.internal',
]);

function isPrivateIp(hostname: string): boolean {
  if (/^10\./.test(hostname)) return true;
  if (/^192\.168\./.test(hostname)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)) return true;
  if (/^127\./.test(hostname)) return true;
  if (/^169\.254\./.test(hostname)) return true;
  return false;
}

export function validateExternalUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || isPrivateIp(host) || host.endsWith('.local')) {
    throw new Error('Requests to internal or loopback addresses are blocked.');
  }
  return parsed;
}

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export async function callOpenAICompatible(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  messages: ChatTurn[];
  onDelta: (text: string) => void;
}): Promise<string> {
  const cleanBase = params.baseUrl.replace(/\/+$/, '');
  const endpoint = validateExternalUrl(`${cleanBase}/chat/completions`).toString();

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      stream: true,
      messages: [
        { role: 'system', content: params.systemInstruction },
        ...params.messages.map((m) => ({
          role: m.role === 'system' ? 'user' : m.role,
          content: m.content,
        })),
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Provider returned HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming response unavailable from provider.');

  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const json = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          params.onDelta(delta);
        }
      } catch {
        // Ignore partial SSE JSON chunks
      }
    }
  }
  return fullText;
}

export async function callAnthropic(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  messages: ChatTurn[];
  onDelta: (text: string) => void;
}): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': params.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 4096,
      system: params.systemInstruction,
      stream: true,
      messages: params.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role, content: m.content })),
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic returned HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming response unavailable from Anthropic.');

  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      try {
        const json = JSON.parse(data) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (json.type === 'content_block_delta' && json.delta?.text) {
          fullText += json.delta.text;
          params.onDelta(json.delta.text);
        }
      } catch {
        // Ignore partial chunk
      }
    }
  }
  return fullText;
}

export function getServiceKeyPresence() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    custom: Boolean(process.env.CUSTOM_OPENAI_API_KEY?.trim() && process.env.CUSTOM_OPENAI_BASE_URL?.trim()),
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    webSearch: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.WEB_SEARCH_API_KEY?.trim()),
    storage: Boolean(process.env.STORAGE_BUCKET_URL?.trim()),
    sandbox: true,
    analytics: Boolean(process.env.ANALYTICS_WRITE_KEY?.trim()),
  };
}
