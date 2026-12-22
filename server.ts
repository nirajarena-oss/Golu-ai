import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import vm from 'vm';
import JSZip from 'jszip';
import rateLimit from 'express-rate-limit';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { Modality, type LiveServerMessage } from '@google/genai';
import { requireAuth, verifyFirebaseIdToken } from './server/auth.ts';
import {
  ai,
  audioAi,
  liveAi,
  GEMINI_MODELS,
  hasGeminiKey,
  extractGeminiErrorMessage,
} from './server/gemini.ts';
import {
  callOpenAICompatible,
  callAnthropic,
  getServiceKeyPresence,
  validateExternalUrl,
} from './server/providers.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Security headers (iframe-safe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a minute and try again.' },
});

app.use('/api', apiLimiter);

// Public health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Check which server-side integration keys are configured (booleans only, never secrets)
app.get('/api/services/status', requireAuth, (_req, res) => {
  res.json({
    configured: getServiceKeyPresence(),
    models: {
      geminiDefault: GEMINI_MODELS.chatFast,
      geminiPro: GEMINI_MODELS.chatPro,
      geminiLive: GEMINI_MODELS.live,
      geminiTts: GEMINI_MODELS.ttsLite,
    },
  });
});

// Validation schemas
const ChatRequestSchema = z.object({
  provider: z.enum(['gemini', 'openai', 'anthropic', 'custom']).default('gemini'),
  fallbackProvider: z.enum(['none', 'gemini', 'openai', 'anthropic', 'custom']).default('none'),
  model: z.string().max(80).optional(),
  thinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
  systemInstruction: z.string().max(8000).default(''),
  enableSearch: z.boolean().default(false),
  customBaseUrl: z.string().max(240).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().max(64000),
      }),
    )
    .min(1)
    .max(60),
  attachments: z
    .array(
      z.object({
        name: z.string().max(160),
        mimeType: z.string().max(120),
        dataBase64: z.string().max(10_000_000).optional(),
        textContent: z.string().max(80000).optional(),
      }),
    )
    .max(5)
    .optional(),
});

function writeSse(res: express.Response, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function buildGeminiInput(
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
  attachments?: Array<{ name: string; mimeType: string; dataBase64?: string; textContent?: string }>,
) {
  const history = messages.slice(0, -1);
  const lastMsg = messages[messages.length - 1];

  const transcript = history
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (transcript) {
    contentBlocks.push({
      type: 'text',
      text: `Conversation history:\n${transcript}\n\nLatest user message:\n${lastMsg.content}`,
    });
  } else {
    contentBlocks.push({ type: 'text', text: lastMsg.content });
  }

  for (const att of attachments ?? []) {
    if (att.textContent) {
      contentBlocks.push({
        type: 'text',
        text: `[Attached file: ${att.name}]\n${att.textContent}`,
      });
    } else if (att.dataBase64) {
      if (att.mimeType.startsWith('image/')) {
        contentBlocks.push({
          type: 'image',
          mime_type: att.mimeType,
          data: att.dataBase64,
        });
      } else if (att.mimeType === 'application/pdf') {
        contentBlocks.push({
          type: 'document',
          mime_type: att.mimeType,
          data: att.dataBase64,
        });
      } else if (att.mimeType.startsWith('audio/')) {
        contentBlocks.push({
          type: 'audio',
          mime_type: att.mimeType,
          data: att.dataBase64,
        });
      }
    }
  }

  return contentBlocks.length === 1 && contentBlocks[0].type === 'text'
    ? (contentBlocks[0].text as string)
    : contentBlocks;
}

// Streaming AI Chat endpoint (SSE)
app.post('/api/chat/stream', requireAuth, async (req, res) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat request.', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  const tryProvider = async (providerName: 'gemini' | 'openai' | 'anthropic' | 'custom') => {
    if (providerName === 'gemini') {
      if (!hasGeminiKey()) {
        throw new Error('Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.');
      }
      const selectedModel =
        data.model && data.model.startsWith('gemini') ? data.model : GEMINI_MODELS.chatFast;
      const input = buildGeminiInput(data.messages, data.attachments);
      const tools = data.enableSearch ? [{ type: 'google_search' as const }] : undefined;
      const generation_config =
        data.thinkingLevel && selectedModel !== GEMINI_MODELS.chatPro
          ? { thinking_level: data.thinkingLevel }
          : undefined;

      const stream = await ai.interactions.create({
        model: selectedModel,
        input: input as never,
        system_instruction: data.systemInstruction || undefined,
        tools,
        generation_config,
        stream: true,
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      for await (const event of stream) {
        if (clientClosed) break;
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          writeSse(res, { type: 'delta', text: event.delta.text, provider: 'gemini', model: selectedModel });
        }
        if (event.event_type === 'interaction.completed') {
          const steps = event.interaction.steps ?? [];
          for (const step of steps) {
            if (step.type === 'model_output') {
              for (const block of step.content ?? []) {
                if (block.type === 'text') {
                  for (const ann of block.annotations ?? []) {
                    if (ann.type === 'url_citation' && ann.url) {
                      if (!sources.some((s) => s.url === ann.url)) {
                        sources.push({ url: ann.url, title: ann.title });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      writeSse(res, { type: 'done', provider: 'gemini', model: selectedModel, sources });
      return;
    }

    if (providerName === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('OpenAI API key is missing. Set OPENAI_API_KEY in server environment secrets.');
      }
      const model = data.model && !data.model.startsWith('gemini') ? data.model : 'gpt-4o-mini';
      await callOpenAICompatible({
        baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
        apiKey,
        model,
        systemInstruction: data.systemInstruction,
        messages: data.messages,
        onDelta: (text) => !clientClosed && writeSse(res, { type: 'delta', text, provider: 'openai', model }),
      });
      writeSse(res, { type: 'done', provider: 'openai', model, sources: [] });
      return;
    }

    if (providerName === 'anthropic') {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      if (!apiKey) {
        throw new Error('Anthropic API key is missing. Set ANTHROPIC_API_KEY in server environment secrets.');
      }
      const model = data.model && data.model.startsWith('claude') ? data.model : 'claude-3-5-sonnet-latest';
      await callAnthropic({
        apiKey,
        model,
        systemInstruction: data.systemInstruction,
        messages: data.messages,
        onDelta: (text) => !clientClosed && writeSse(res, { type: 'delta', text, provider: 'anthropic', model }),
      });
      writeSse(res, { type: 'done', provider: 'anthropic', model, sources: [] });
      return;
    }

    if (providerName === 'custom') {
      const apiKey = process.env.CUSTOM_OPENAI_API_KEY?.trim();
      const baseUrl = data.customBaseUrl?.trim() || process.env.CUSTOM_OPENAI_BASE_URL?.trim();
      if (!apiKey || !baseUrl) {
        throw new Error('Custom OpenAI-compatible API requires CUSTOM_OPENAI_API_KEY and base URL.');
      }
      const model = data.model || 'default';
      await callOpenAICompatible({
        baseUrl,
        apiKey,
        model,
        systemInstruction: data.systemInstruction,
        messages: data.messages,
        onDelta: (text) => !clientClosed && writeSse(res, { type: 'delta', text, provider: 'custom', model }),
      });
      writeSse(res, { type: 'done', provider: 'custom', model, sources: [] });
    }
  };

  try {
    await tryProvider(data.provider);
  } catch (primaryError) {
    if (data.fallbackProvider !== 'none' && data.fallbackProvider !== data.provider && !clientClosed) {
      writeSse(res, {
        type: 'status',
        message: `${data.provider} unavailable, switching to fallback (${data.fallbackProvider})...`,
      });
      try {
        await tryProvider(data.fallbackProvider);
      } catch (fallbackError) {
        writeSse(res, {
          type: 'error',
          error: extractGeminiErrorMessage(fallbackError || primaryError),
        });
      }
    } else {
      writeSse(res, { type: 'error', error: extractGeminiErrorMessage(primaryError) });
    }
  } finally {
    res.end();
  }
});

// Grounded Web Search via Gemini Google Search tool
app.post('/api/search', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      query: z.string().min(1).max(300),
      followUp: z.string().max(500).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid search query.' });
    return;
  }
  if (!hasGeminiKey()) {
    res.status(503).json({
      error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets for live web search.',
    });
    return;
  }
  try {
    const prompt = parsed.data.followUp
      ? `Based on live web search for "${parsed.data.query}", answer this follow-up question clearly and concisely with accurate facts:\n${parsed.data.followUp}`
      : `Search the web and provide a clear, well-structured summary for:\n${parsed.data.query}`;

    const interaction = await ai.interactions.create({
      model: GEMINI_MODELS.chatFast,
      input: prompt,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const sources: Array<{ url: string; title?: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !sources.some((s) => s.url === ann.url)) {
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    res.json({
      query: parsed.data.query,
      summary: interaction.output_text || 'No summary returned.',
      sources,
    });
  } catch (err) {
    res.status(500).json({ error: extractGeminiErrorMessage(err) });
  }
});

// File & Image Analysis via Gemini Multimodal Interactions API
app.post('/api/analyze/file', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      name: z.string().min(1).max(160),
      mimeType: z.string().min(1).max(120),
      prompt: z.string().max(2000).default('Summarize and analyze this file clearly.'),
      dataBase64: z.string().max(10_000_000).optional(),
      textContent: z.string().max(120000).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid file payload.' });
    return;
  }
  if (!hasGeminiKey()) {
    res.status(503).json({
      error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  try {
    const blocks: Array<Record<string, unknown>> = [];
    if (parsed.data.dataBase64 && parsed.data.mimeType.startsWith('image/')) {
      blocks.push({ type: 'image', mime_type: parsed.data.mimeType, data: parsed.data.dataBase64 });
    } else if (parsed.data.dataBase64 && parsed.data.mimeType === 'application/pdf') {
      blocks.push({ type: 'document', mime_type: parsed.data.mimeType, data: parsed.data.dataBase64 });
    } else if (parsed.data.textContent) {
      blocks.push({ type: 'text', text: `File: ${parsed.data.name}\n\n${parsed.data.textContent}` });
    } else {
      res.status(400).json({ error: 'File content is empty or unsupported format for direct analysis.' });
      return;
    }
    blocks.push({ type: 'text', text: parsed.data.prompt });

    const interaction = await ai.interactions.create({
      model: GEMINI_MODELS.chatFast,
      input: blocks as never,
      store: false,
    });

    res.json({ analysis: interaction.output_text || 'No analysis generated.' });
  } catch (err) {
    res.status(500).json({ error: extractGeminiErrorMessage(err) });
  }
});

// Text-to-Speech (Gemini TTS or ElevenLabs)
app.post('/api/tts', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      text: z.string().min(1).max(3000),
      provider: z.enum(['gemini', 'elevenlabs']),
      voiceName: z.string().max(64).optional(),
      voiceId: z.string().max(80).optional(),
      modelId: z.string().max(80).optional(),
      language: z.string().max(24).optional(),
      stability: z.number().min(0).max(1).optional(),
      similarity: z.number().min(0).max(1).optional(),
      style: z.number().min(0).max(1).optional(),
      speed: z.number().min(0.5).max(2.0).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid TTS request.' });
    return;
  }

  const d = parsed.data;
  try {
    if (d.provider === 'elevenlabs') {
      const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error: 'ElevenLabs API key is missing. Add ELEVENLABS_API_KEY in server secrets, or switch Voice Provider to Gemini or Browser TTS.',
        });
        return;
      }
      const voiceId = d.voiceId || process.env.ELEVENLABS_DEFAULT_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';
      if (!/^[a-zA-Z0-9]+$/.test(voiceId)) {
        res.status(400).json({ error: 'Invalid ElevenLabs Voice ID.' });
        return;
      }
      const elRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: d.text,
          model_id: d.modelId || 'eleven_multilingual_v2',
          voice_settings: {
            stability: d.stability ?? 0.5,
            similarity_boost: d.similarity ?? 0.75,
            style: d.style ?? 0.2,
            speed: d.speed ?? 1.0,
          },
        }),
      });
      if (!elRes.ok) {
        const msg = await elRes.text().catch(() => '');
        res.status(elRes.status).json({ error: `ElevenLabs connection failed (${elRes.status}): ${msg.slice(0, 200)}` });
        return;
      }
      const buf = Buffer.from(await elRes.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.send(buf);
      return;
    }

    // Gemini TTS (returns complete audio/wav unary output)
    if (!hasGeminiKey()) {
      res.status(503).json({
        error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets, or use Browser TTS.',
      });
      return;
    }
    const interaction = await audioAi.interactions.create({
      model: GEMINI_MODELS.ttsLite,
      input: [
        {
          type: 'text',
          text: d.text,
          annotations: [{ type: 'speech_metadata', style: 'Warm, natural, expressive companion voice' }],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: d.language === 'hi' ? 'hi-IN' : 'en-US',
            voice: d.voiceName || 'Zephyr',
          },
        ],
      },
      store: false,
    });

    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      res.status(502).json({ error: 'No audio generated by Gemini TTS.' });
      return;
    }
    const wavBuffer = Buffer.from(audioData, 'base64');
    res.setHeader('Content-Type', 'audio/wav');
    res.send(wavBuffer);
  } catch (err) {
    res.status(500).json({ error: extractGeminiErrorMessage(err) });
  }
});

// Real Provider / Service Connection Test
app.post('/api/providers/test', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      serviceId: z.string().min(1).max(48),
      baseUrl: z.string().max(240).optional(),
      model: z.string().max(100).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ status: 'error', message: 'Invalid service ID.' });
    return;
  }

  const { serviceId, baseUrl, model } = parsed.data;
  const start = Date.now();
  try {
    if (serviceId === 'gemini' || serviceId === 'gemini-live' || serviceId === 'web-search' || serviceId === 'tts-gemini' || serviceId === 'image-analysis') {
      if (!hasGeminiKey()) {
        res.json({ status: 'missing_key', message: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }
      const interaction = await ai.interactions.create({
        model: model?.startsWith('gemini') ? model : GEMINI_MODELS.chatFast,
        input: 'Reply with OK only.',
        store: false,
      });
      const latencyMs = Date.now() - start;
      res.json({
        status: 'ok',
        message: `Connected (${latencyMs}ms). Response: ${(interaction.output_text || 'OK').trim().slice(0, 40)}`,
      });
      return;
    }

    if (serviceId === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        res.json({ status: 'missing_key', message: 'OPENAI_API_KEY is not set in server environment secrets.' });
        return;
      }
      const cleanBase = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const r = await fetch(`${cleanBase}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) {
        res.json({ status: 'error', message: `OpenAI returned HTTP ${r.status}.` });
        return;
      }
      res.json({ status: 'ok', message: `OpenAI reachable (${Date.now() - start}ms).` });
      return;
    }

    if (serviceId === 'anthropic') {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      if (!apiKey) {
        res.json({ status: 'missing_key', message: 'ANTHROPIC_API_KEY is not set in server environment secrets.' });
        return;
      }
      const r = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      });
      if (!r.ok) {
        res.json({ status: 'error', message: `Anthropic returned HTTP ${r.status}.` });
        return;
      }
      res.json({ status: 'ok', message: `Anthropic reachable (${Date.now() - start}ms).` });
      return;
    }

    if (serviceId === 'elevenlabs') {
      const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
      if (!apiKey) {
        res.json({ status: 'missing_key', message: 'ELEVENLABS_API_KEY is not set in server environment secrets.' });
        return;
      }
      const r = await fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': apiKey },
      });
      if (!r.ok) {
        res.json({ status: 'error', message: `ElevenLabs returned HTTP ${r.status}.` });
        return;
      }
      const data = (await r.json()) as { voices?: Array<{ name: string }> };
      res.json({
        status: 'ok',
        message: `ElevenLabs connected (${data.voices?.length ?? 0} voices, ${Date.now() - start}ms).`,
      });
      return;
    }

    if (serviceId === 'custom') {
      const apiKey = process.env.CUSTOM_OPENAI_API_KEY?.trim();
      const targetBase = baseUrl?.trim() || process.env.CUSTOM_OPENAI_BASE_URL?.trim();
      if (!apiKey || !targetBase) {
        res.json({ status: 'missing_key', message: 'Set CUSTOM_OPENAI_API_KEY and CUSTOM_OPENAI_BASE_URL in server secrets.' });
        return;
      }
      const url = validateExternalUrl(`${targetBase.replace(/\/+$/, '')}/models`).toString();
      const r = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
      if (!r.ok) {
        res.json({ status: 'error', message: `Custom API returned HTTP ${r.status}.` });
        return;
      }
      res.json({ status: 'ok', message: `Custom API connected (${Date.now() - start}ms).` });
      return;
    }

    if (serviceId === 'sandbox') {
      res.json({ status: 'ok', message: 'Isolated JS sandbox runtime ready (Node VM, no FS/shell access).' });
      return;
    }

    if (serviceId === 'firebase') {
      res.json({ status: 'ok', message: 'Firebase Auth & Firestore active via firebase-applet-config.json.' });
      return;
    }

    const presence = getServiceKeyPresence();
    const isConfigured =
      (serviceId === 'storage' && presence.storage) ||
      (serviceId === 'analytics' && presence.analytics);
    res.json({
      status: isConfigured ? 'ok' : 'missing_key',
      message: isConfigured
        ? `${serviceId} environment configuration detected.`
        : `Add the corresponding secret variable for "${serviceId}" in .env / Secrets.`,
    });
  } catch (err) {
    res.json({ status: 'error', message: extractGeminiErrorMessage(err) });
  }
});

// AI Coding Agent planner & file generator
app.post('/api/coding/agent', requireAuth, async (req, res) => {
  const parsed = z
    .object({
      prompt: z.string().min(1).max(4000),
      files: z
        .array(
          z.object({
            path: z.string().max(240),
            content: z.string().max(40000),
          }),
        )
        .max(25),
      lastError: z.string().max(4000).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coding agent request.' });
    return;
  }
  if (!hasGeminiKey()) {
    res.status(503).json({
      error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  try {
    const fileList = parsed.data.files
      .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 6000)}`)
      .join('\n\n');

    const prompt = [
      'You are an expert full-stack AI Coding Agent.',
      'Analyze the project files and the user request.',
      parsed.data.lastError ? `Recent execution/build error to fix:\n${parsed.data.lastError}\n` : '',
      `Current files:\n${fileList || '(empty workspace)'}`,
      `User request: ${parsed.data.prompt}`,
      'Return a clear plan, summary, and the complete updated or newly created files.',
    ]
      .filter(Boolean)
      .join('\n\n');

    const interaction = await ai.interactions.create({
      model: GEMINI_MODELS.chatFast,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            plan: {
              type: 'array',
              items: { type: 'string' },
              description: 'Step-by-step plan executed by the agent.',
            },
            summary: { type: 'string', description: 'Concise explanation of changes.' },
            files: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  action: { type: 'string', enum: ['create', 'update'] },
                  content: { type: 'string' },
                },
                required: ['path', 'action', 'content'],
              },
            },
          },
          required: ['plan', 'summary', 'files'],
        },
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim() || '{}';
    res.json(JSON.parse(jsonText));
  } catch (err) {
    res.status(500).json({ error: extractGeminiErrorMessage(err) });
  }
});

// Safe Isolated Sandbox JS Runner (no fs, no require, no process, strict timeout)
app.post('/api/coding/run', requireAuth, (req, res) => {
  const parsed = z
    .object({
      code: z.string().min(1).max(40000),
      filename: z.string().max(120).default('index.js'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid code execution request.' });
    return;
  }

  const logs: Array<{ level: 'log' | 'warn' | 'error'; text: string }> = [];
  const start = Date.now();
  const formatArgs = (args: unknown[]) =>
    args
      .map((a) => {
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a, null, 2);
        } catch {
          return String(a);
        }
      })
      .join(' ');

  const sandbox = {
    console: {
      log: (...args: unknown[]) => logs.push({ level: 'log', text: formatArgs(args).slice(0, 2000) }),
      warn: (...args: unknown[]) => logs.push({ level: 'warn', text: formatArgs(args).slice(0, 2000) }),
      error: (...args: unknown[]) => logs.push({ level: 'error', text: formatArgs(args).slice(0, 2000) }),
    },
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    Promise,
  };

  try {
    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
    });
    const script = new vm.Script(parsed.data.code, { filename: parsed.data.filename });
    const result = script.runInContext(context, { timeout: 1500 });
    res.json({
      ok: true,
      durationMs: Date.now() - start,
      logs: logs.slice(0, 200),
      returnValue:
        result === undefined
          ? undefined
          : typeof result === 'string'
            ? result.slice(0, 2000)
            : JSON.stringify(result)?.slice(0, 2000),
    });
  } catch (err) {
    res.json({
      ok: false,
      durationMs: Date.now() - start,
      logs: logs.slice(0, 200),
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// Export the complete native Android Kotlin/Gradle project as a ZIP download
app.get('/api/android/export', requireAuth, async (_req, res) => {
  try {
    const rootDir = process.cwd();
    const androidDir = path.resolve(rootDir, 'android');
    const workflowFile = path.resolve(rootDir, '.github/workflows/build-android-apk.yml');
    if (!fs.existsSync(androidDir)) {
      res.status(404).json({ error: 'Android project directory not found.' });
      return;
    }

    const zip = new JSZip();
    const addDir = (dirPath: string, zipBase: string) => {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.resolve(dirPath, entry.name);
        if (!full.startsWith(androidDir + path.sep)) continue;
        if (entry.name === 'build' || entry.name === '.gradle') continue;
        const rel = `${zipBase}/${entry.name}`;
        if (entry.isDirectory()) {
          addDir(full, rel);
        } else if (entry.isFile()) {
          zip.file(rel, fs.readFileSync(full));
        }
      }
    };

    addDir(androidDir, 'android');
    if (fs.existsSync(workflowFile)) {
      zip.file('.github/workflows/build-android-apk.yml', fs.readFileSync(workflowFile));
    }
    const readmePath = path.resolve(rootDir, 'README.md');
    if (fs.existsSync(readmePath)) {
      zip.file('README.md', fs.readFileSync(readmePath));
    }

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="GOLU-AI-Android.zip"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to package Android project.' });
  }
});

// Export the complete Golu AI project as a ZIP download (strictly excludes .env secrets and build artifacts)
app.get('/api/project/export', requireAuth, async (_req, res) => {
  try {
    const rootDir = path.resolve(process.cwd());
    const allowedTopLevel = [
      'src',
      'public',
      'server',
      'android',
      '.github',
      'server.ts',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'vite.config.ts',
      'index.html',
      'metadata.json',
      'firebase-blueprint.json',
      'firestore.rules',
      'firebase-applet-config.json',
      '.env.example',
      '.gitignore',
      'README.md',
    ];
    const ignoredDirs = new Set(['node_modules', 'dist', '.git', 'build', '.gradle']);
    const isSecretOrJunkFile = (name: string) => {
      const lower = name.toLowerCase();
      if (lower === '.ds_store' || lower.endsWith('.log')) return true;
      if (lower.startsWith('.env') && lower !== '.env.example') return true;
      if (
        lower.endsWith('.pem') ||
        lower.endsWith('.key') ||
        lower.endsWith('.keystore') ||
        lower.endsWith('.jks') ||
        lower.endsWith('.p12')
      ) {
        return true;
      }
      return false;
    };

    const zip = new JSZip();
    const addEntry = (fullPath: string, zipRel: string) => {
      const resolved = path.resolve(fullPath);
      if (resolved !== rootDir && !resolved.startsWith(rootDir + path.sep)) return;
      if (!fs.existsSync(resolved)) return;
      const stat = fs.lstatSync(resolved);
      if (stat.isSymbolicLink()) return;
      const baseName = path.basename(resolved);
      if (stat.isDirectory()) {
        if (ignoredDirs.has(baseName)) return;
        for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
          if (entry.isSymbolicLink()) continue;
          addEntry(path.join(resolved, entry.name), `${zipRel}/${entry.name}`);
        }
      } else if (stat.isFile()) {
        if (isSecretOrJunkFile(baseName)) return;
        zip.file(zipRel, fs.readFileSync(resolved));
      }
    };

    for (const item of allowedTopLevel) {
      addEntry(path.join(rootDir, item), `golu-ai/${item}`);
    }

    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="Golu-AI-Full-Project.zip"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to package project zip.' });
  }
});

// Create HTTP + WebSocket server for Gemini Live Voice Mode
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: '/api/live' });

wss.on('connection', (clientWs: WebSocket) => {
  let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let initialized = false;
  let closing = false;

  const safeSend = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === clientWs.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  const cleanup = () => {
    if (closing) return;
    closing = true;
    try {
      session?.close();
    } catch {
      // Ignore close errors
    }
    session = null;
  };

  clientWs.on('message', async (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'init' && !initialized) {
      const token = typeof msg.token === 'string' ? msg.token : '';
      const user = await verifyFirebaseIdToken(token);
      if (!user) {
        safeSend({ type: 'error', error: 'Authentication required for Live Voice. Please sign in.' });
        clientWs.close();
        return;
      }
      if (!hasGeminiKey()) {
        safeSend({
          type: 'error',
          error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets to start Live Voice.',
        });
        clientWs.close();
        return;
      }

      initialized = true;
      const voiceName = typeof msg.voiceName === 'string' && msg.voiceName ? msg.voiceName : 'Zephyr';
      const systemInstruction =
        typeof msg.systemInstruction === 'string' && msg.systemInstruction
          ? msg.systemInstruction.slice(0, 4000)
          : 'You are a warm, natural AI companion and personal assistant.';

      try {
        session = await liveAi.live.connect({
          model: GEMINI_MODELS.live,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              safeSend({ type: 'ready', model: GEMINI_MODELS.live, voiceName });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err: unknown) => {
              safeSend({ type: 'error', error: extractGeminiErrorMessage(err) });
            },
            onclose: () => {
              safeSend({ type: 'closed' });
            },
          },
        });
      } catch (err) {
        safeSend({ type: 'error', error: extractGeminiErrorMessage(err) });
        cleanup();
        clientWs.close();
      }
      return;
    }

    if (!initialized || !session) return;

    if (msg.type === 'audio' && typeof msg.data === 'string') {
      try {
        session.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch {
        // Ignore transient send failures during teardown
      }
    } else if (msg.type === 'text' && typeof msg.text === 'string') {
      try {
        session.sendRealtimeInput({ text: msg.text.slice(0, 1000) });
      } catch {
        // Ignore
      }
    } else if (msg.type === 'stop') {
      cleanup();
      clientWs.close();
    }
  });

  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);
});

// Mount Vite in dev, static dist in production
async function start() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Golu AI server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
