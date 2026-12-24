import { GoogleGenAI } from '@google/genai';
import { isProviderConfigured, type ProviderId } from './config.ts';
import {
  buildImageEditPrompt,
  buildSystemInstruction,
  type ImageEditOperation,
} from './identity.ts';

export interface ChatAttachment {
  name: string;
  mimeType: string;
  data: string; // raw base64 (without data: prefix)
}

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
}

export interface ProviderModelInfo {
  id: string;
  label: string;
  description: string;
  tier: 'fast' | 'standard' | 'advanced';
  supportsThinking: boolean;
  supportsVision: boolean;
  defaultThinking: 'minimal' | 'low' | 'medium' | 'high';
}

export interface ProviderStatusInfo {
  id: ProviderId;
  name: string;
  configured: boolean;
  statusLabel: string;
  models: ProviderModelInfo[];
  imageModels: Array<{
    id: string;
    label: string;
    description: string;
    supportsResolution: boolean;
  }>;
}

export const GEMINI_CHAT_MODELS: ProviderModelInfo[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    description: 'Ultra-fast multimodal reasoning, bilingual Arabic & English chat, coding, and documents',
    tier: 'standard',
    supportsThinking: true,
    supportsVision: true,
    defaultThinking: 'minimal',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini Flash Lite',
    description: 'Lowest-latency responses for quick answers, translations, and everyday chat',
    tier: 'fast',
    supportsThinking: true,
    supportsVision: true,
    defaultThinking: 'minimal',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'Deep analytical reasoning, complex coding, math, and architectural planning',
    tier: 'advanced',
    supportsThinking: true,
    supportsVision: true,
    defaultThinking: 'low',
  },
];

export const GEMINI_IMAGE_MODELS = [
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Gemini Flash Image',
    description: 'Fast image generation and localized image-to-image editing',
    supportsResolution: false,
  },
  {
    id: 'gemini-nano-banana-3',
    label: 'Nano Banana 3',
    description: 'High-craft image generation and editing at 1K, 2K, or 4K resolution',
    supportsResolution: true,
  },
];

const ALLOWED_GEMINI_CHAT_MODELS = new Set(GEMINI_CHAT_MODELS.map((m) => m.id));

export function getProvidersStatus(): ProviderStatusInfo[] {
  const configured = isProviderConfigured('gemini');
  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      configured,
      statusLabel: configured ? 'Connected' : 'Not configured',
      models: GEMINI_CHAT_MODELS,
      imageModels: GEMINI_IMAGE_MODELS,
    },
  ];
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';
let cachedAudioClient: GoogleGenAI | null = null;
let cachedAudioKey = '';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings -> Secrets.');
  }
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedGeminiKey = apiKey;
  }
  return cachedGeminiClient;
}

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
export function getGeminiAudioClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings -> Secrets.');
  }
  if (!cachedAudioClient || cachedAudioKey !== apiKey) {
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedAudioKey = apiKey;
  }
  return cachedAudioClient;
}

export function formatApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('NOT_CONFIGURED') || raw.includes('is not configured on the server')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('Unauthorized')) {
    return {
      status: 401,
      message: 'API key was rejected by Google Gemini. Please verify GEMINI_API_KEY in Settings -> Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Permission denied by Google Gemini. Verify your API key and billing access in Settings -> Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429') || raw.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message: 'Provider quota or rate limit exceeded. This model may require a billing-enabled paid API key in Settings -> Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return { status: 404, message: `Requested Gemini model was not found or is unavailable: ${raw.slice(0, 180)}` };
  }
  return { status: 502, message: raw.slice(0, 300) || 'Google Gemini request failed.' };
}

function buildGeminiContentBlocks(text: string, attachments?: ChatAttachment[]) {
  const blocks: Array<Record<string, unknown>> = [];

  if (attachments && attachments.length > 0) {
    for (const att of attachments) {
      if (att.mimeType.startsWith('image/')) {
        blocks.push({
          type: 'image',
          mime_type: att.mimeType,
          data: att.data,
        });
      } else if (att.mimeType === 'application/pdf') {
        blocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: att.data,
        });
      } else {
        try {
          const decoded = Buffer.from(att.data, 'base64').toString('utf8').slice(0, 80_000);
          blocks.push({
            type: 'text',
            text: `[Attached file: ${att.name}]\n${decoded}\n[End attached file]`,
          });
        } catch {
          blocks.push({
            type: 'text',
            text: `[Attached file: ${att.name} could not be decoded as UTF-8 text]`,
          });
        }
      }
    }
  }

  if (text.trim()) {
    blocks.push({ type: 'text', text: text.trim() });
  } else if (blocks.length > 0) {
    blocks.push({ type: 'text', text: 'Please analyze the attached file(s).' });
  }

  return blocks;
}

export interface StreamChatParams {
  model: string;
  messages: ChatTurnMessage[];
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  userMemory?: string[];
  voiceMode?: boolean;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}

export async function streamChatCompletion(params: StreamChatParams): Promise<string> {
  if (!isProviderConfigured('gemini')) {
    throw new Error('NOT_CONFIGURED: GEMINI_API_KEY is not configured on the server.');
  }

  const ai = getGeminiClient();
  const { model, messages, thinkingLevel, userMemory, voiceMode, signal, onDelta } = params;
  const safeModel = ALLOWED_GEMINI_CHAT_MODELS.has(model) ? model : 'gemini-helium';
  const modelMeta = GEMINI_CHAT_MODELS.find((m) => m.id === safeModel)!;

  const latest = messages[messages.length - 1];
  const prior = messages.slice(0, -1);

  let input: unknown;
  if (prior.length === 0) {
    const blocks = buildGeminiContentBlocks(latest.content, latest.attachments);
    input =
      blocks.length === 1 && blocks[0].type === 'text' && typeof blocks[0].text === 'string'
        ? blocks[0].text
        : blocks;
  } else {
    const steps: Array<Record<string, unknown>> = [];
    for (const msg of prior) {
      if (msg.role === 'user') {
        steps.push({
          type: 'user_input',
          content: buildGeminiContentBlocks(msg.content, msg.attachments),
        });
      } else {
        steps.push({
          type: 'model_output',
          content: [{ type: 'text', text: msg.content }],
        });
      }
    }
    steps.push({
      type: 'user_input',
      content: buildGeminiContentBlocks(latest.content, latest.attachments),
    });
    input = steps;
  }

  const candidateModels = [
    safeModel,
    'gemini-3.5-flash-lite',
    'gemini-helium',
    'gemini-4-neon',
  ].filter((m, i, arr) => arr.indexOf(m) === i);

  let fullText = '';
  let lastErr: unknown = null;

  for (const modelCandidate of candidateModels) {
    try {
      const candidateMeta = GEMINI_CHAT_MODELS.find((m) => m.id === modelCandidate);
      let resolvedThinking: 'minimal' | 'low' | 'medium' | 'high' =
        thinkingLevel || candidateMeta?.defaultThinking || 'minimal';
      if (modelCandidate === 'gemini-4-neon' && resolvedThinking === 'minimal') {
        resolvedThinking = 'low';
      }

      const requestPayload: Record<string, unknown> = {
        model: modelCandidate,
        input,
        system_instruction: buildSystemInstruction({ userMemory, voiceMode }),
        generation_config: { thinking_level: resolvedThinking },
        stream: true,
        store: false,
      };

      const stream = (await ai.interactions.create(
        requestPayload as Parameters<typeof ai.interactions.create>[0]
      )) as unknown as AsyncIterable<{
        event_type?: string;
        delta?: { type?: string; text?: string };
      }>;

      for await (const event of stream) {
        if (signal?.aborted) break;
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          onDelta(event.delta.text);
        }
      }

      return fullText;
    } catch (err) {
      lastErr = err;
      const msg = String((err as { message?: string })?.message || '');
      if (msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('not found')) {
        continue;
      }
      throw err;
    }
  }

  throw lastErr || new Error('All candidate models failed to generate response.');
}

export interface GeneratedImageResult {
  imageDataUrl: string;
  mimeType: string;
  model: string;
  caption?: string;
}

function extractImageFromInteraction(interaction: {
  output_image?: { data?: string; mime_type?: string };
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }>;
  }>;
}): { data: string; mimeType: string; caption?: string } {
  if (interaction.output_image?.data) {
    return {
      data: interaction.output_image.data,
      mimeType: interaction.output_image.mime_type || 'image/png',
      caption: interaction.output_text,
    };
  }

  let caption = interaction.output_text || '';
  for (const step of interaction.steps || []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block.type === 'image' && block.data) {
          return {
            data: block.data,
            mimeType: block.mime_type || 'image/png',
            caption: caption || undefined,
          };
        }
        if (block.type === 'text' && block.text && !caption) {
          caption = block.text;
        }
      }
    }
  }

  throw new Error(
    caption
      ? `The image model returned text instead of an image: ${caption.slice(0, 220)}`
      : 'No image output was returned by the model. Please adjust your prompt and try again.'
  );
}

export async function generateGeminiImage(params: {
  prompt: string;
  model: string;
  aspectRatio: string;
  imageSize?: '1K' | '2K' | '4K';
}): Promise<GeneratedImageResult> {
  const ai = getGeminiClient();
  const safeModel =
    params.model === 'gemini-nano-banana-3'
      ? 'gemini-nano-banana-3'
      : 'gemini-3.1-flash-lite-image';

  const responseFormat: Record<string, string> = {
    type: 'image',
    aspect_ratio: params.aspectRatio || '1:1',
  };

  if (safeModel === 'gemini-nano-banana-3' && params.imageSize) {
    responseFormat.image_size = params.imageSize;
  }

  const interaction = (await ai.interactions.create({
    model: safeModel,
    input: params.prompt.trim(),
    response_format: responseFormat,
    store: false,
  } as Parameters<typeof ai.interactions.create>[0])) as unknown as {
    output_image?: { data?: string; mime_type?: string };
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }>;
    }>;
  };

  const extracted = extractImageFromInteraction(interaction);
  return {
    imageDataUrl: `data:${extracted.mimeType};base64,${extracted.data}`,
    mimeType: extracted.mimeType,
    model: safeModel,
    caption: extracted.caption,
  };
}

export async function editGeminiImage(params: {
  imageBase64: string;
  imageMimeType: string;
  prompt: string;
  operation: ImageEditOperation;
  preserveIdentity: boolean;
  model: string;
  aspectRatio?: string;
  imageSize?: '1K' | '2K' | '4K';
}): Promise<GeneratedImageResult> {
  const ai = getGeminiClient();
  const safeModel =
    params.model === 'gemini-nano-banana-3'
      ? 'gemini-nano-banana-3'
      : 'gemini-3.1-flash-lite-image';

  const engineeredPrompt = buildImageEditPrompt(
    params.prompt,
    params.operation,
    params.preserveIdentity
  );

  const responseFormat: Record<string, string> = {
    type: 'image',
  };
  if (params.aspectRatio && params.aspectRatio !== 'original') {
    responseFormat.aspect_ratio = params.aspectRatio;
  }
  if (safeModel === 'gemini-nano-banana-3' && params.imageSize) {
    responseFormat.image_size = params.imageSize;
  }

  const interaction = (await ai.interactions.create({
    model: safeModel,
    input: [
      {
        type: 'image',
        data: params.imageBase64,
        mime_type: params.imageMimeType,
      },
      {
        type: 'text',
        text: engineeredPrompt,
      },
    ],
    response_format: responseFormat,
    store: false,
  } as Parameters<typeof ai.interactions.create>[0])) as unknown as {
    output_image?: { data?: string; mime_type?: string };
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }>;
    }>;
  };

  const extracted = extractImageFromInteraction(interaction);
  return {
    imageDataUrl: `data:${extracted.mimeType};base64,${extracted.data}`,
    mimeType: extracted.mimeType,
    model: safeModel,
    caption: extracted.caption,
  };
}

export async function testGeminiConnection(model = 'gemini-helium'): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  if (!isProviderConfigured('gemini')) {
    return {
      ok: false,
      latencyMs: 0,
      message: 'GEMINI_API_KEY is not configured on the server.',
    };
  }

  const safeModel = ALLOWED_GEMINI_CHAT_MODELS.has(model) ? model : 'gemini-helium';
  const ai = getGeminiClient();
  const res = await ai.interactions.create({
    model: safeModel,
    input: 'Reply with the single word: OK',
    generation_config: { thinking_level: safeModel === 'gemini-4-neon' ? 'low' : 'minimal' },
    store: false,
  });
  return {
    ok: Boolean(res.output_text),
    latencyMs: Date.now() - started,
    message: res.output_text
      ? `Connected to ${safeModel} (${res.output_text.trim().slice(0, 40)})`
      : 'Received empty response from Google Gemini.',
  };
}

export async function synthesizeGeminiSpeech(params: {
  text: string;
  lang?: 'ar' | 'en';
  dialect?: 'ar-EG' | 'ar-SA' | 'en-US';
  voice?: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
}): Promise<{ audioDataUrl: string; mimeType: string; model: string }> {
  const cleanText = params.text.trim().slice(0, 1200);
  if (!cleanText) {
    throw new Error('Cannot synthesize empty text.');
  }

  const audioAi = getGeminiAudioClient();
  const isArabic = params.lang === 'ar' || /[\u0600-\u06FF]/.test(cleanText);
  const resolvedLanguage = isArabic
    ? params.dialect === 'ar-SA'
      ? 'ar-SA'
      : 'ar-EG'
    : 'en-US';
  const voice = params.voice || 'Zephyr';

  const interaction = (await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style: isArabic
              ? 'Warm, natural, expressive, friendly human-like Arabic voice assistant speaking clearly'
              : 'Warm, natural, expressive, friendly human-like conversational voice assistant',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: resolvedLanguage,
          voice,
        },
      ],
    },
    store: false,
  } as Parameters<typeof audioAi.interactions.create>[0])) as unknown as {
    output_audio?: { data?: string; mime_type?: string };
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };

  let audioData = interaction.output_audio?.data;
  let mimeType = interaction.output_audio?.mime_type || 'audio/wav';

  if (!audioData && Array.isArray(interaction.steps)) {
    for (const step of interaction.steps) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block.type === 'audio' && block.data) {
            audioData = block.data;
            mimeType = block.mime_type || 'audio/wav';
            break;
          }
        }
      }
      if (audioData) break;
    }
  }

  if (!audioData) {
    throw new Error('No audio returned by Gemini TTS.');
  }

  return {
    audioDataUrl: `data:${mimeType};base64,${audioData}`,
    mimeType,
    model: 'gemini-3.8-flash-lite-tts',
  };
}
