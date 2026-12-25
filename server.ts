import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { optionalAuth, requireAdmin, type AuthenticatedRequest } from './server/auth.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_IMAGE_BASE64_BYTES,
  MAX_UPLOAD_BASE64_BYTES,
  isProviderConfigured,
  runtimeSettings,
  type ProviderId,
} from './server/config.ts';
import { getRecentErrorLogs, markActivity, metrics, recordServerError } from './server/logger.ts';
import {
  editGeminiImage,
  formatApiErrorMessage,
  generateGeminiImage,
  getProvidersStatus,
  streamChatCompletion,
  synthesizeGeminiSpeech,
  testGeminiConnection,
} from './server/providers.ts';
import { processVoiceChatPipeline } from './server/voicePipeline.ts';
import { solveSnapHomework } from './server/snapSolve.ts';
import { generateAgentSystemInstruction, chatWithAgent } from './server/agentService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Trust reverse proxy in hosted HTTPS environments so rate limiting works per client
app.set('trust proxy', 1);

// Security headers (configured for iframe preview and Firebase Auth popup compatibility)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    frameguard: false,
  })
);

// Allow all origins (mobile, desktop, in-app browsers, embedded iframes, and missing/null Origin headers)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin && origin !== 'null' ? origin : '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json({ limit: '16mb' }));

// Rate limiters
const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Chat rate limit reached. Please wait a moment before sending another message.' },
});

const imageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Image studio rate limit reached. Please wait a minute before generating again.' },
});

const ttsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Voice synthesis rate limit reached. Please wait a moment.' },
});

const voiceChatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Voice chat rate limit reached. Please slow down.' },
});

const agentGenerateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم تجاوز الحد المسموح لتوليد الوكلاء. يرجى الانتظار دقيقة.' },
});

const agentChatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم إرسال رسائل كثيرة للوكيل. يرجى الانتظار قليلاً.' },
});

app.use('/api/', generalApiLimiter);

// Validation schemas
const attachmentSchema = z.object({
  name: z.string().min(1).max(160),
  mimeType: z.string().min(1).max(80),
  data: z.string().min(1).max(MAX_UPLOAD_BASE64_BYTES),
});

const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(40_000),
  attachments: z.array(attachmentSchema).max(4).optional(),
});

const chatRequestSchema = z.object({
  provider: z.literal('gemini').default('gemini'),
  model: z.enum(['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-neon']).default('gemini-3.5-flash-lite'),
  thinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
  userMemory: z.array(z.string().max(240)).max(25).optional(),
  voiceMode: z.boolean().optional(),
  messages: z.array(chatMessageSchema).min(1).max(60),
});

const snapSolveSchema = z.object({
  imageBase64: z.string().min(1).max(MAX_IMAGE_BASE64_BYTES),
  mimeType: z.string().min(1).max(80).default('image/jpeg'),
  language: z.string().max(20).optional(),
  userMemory: z.array(z.string().max(240)).max(25).optional(),
});

const generateImageSchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  model: z.enum(['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3']).default('gemini-3.1-flash-lite-image'),
  aspectRatio: z
    .enum(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'])
    .default('1:1'),
  imageSize: z.enum(['1K', '2K', '4K']).optional(),
});

const editImageSchema = z.object({
  imageBase64: z.string().min(1).max(MAX_IMAGE_BASE64_BYTES),
  imageMimeType: z.string().min(1).max(40),
  prompt: z.string().trim().min(2).max(2000),
  operation: z
    .enum([
      'custom',
      'background_replace',
      'background_remove',
      'clothing_edit',
      'lighting_improve',
      'object_remove',
      'restoration',
      'cinematic',
      'artistic',
      'variation',
    ])
    .default('custom'),
  preserveIdentity: z.boolean().default(true),
  model: z.enum(['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3']).default('gemini-3.1-flash-lite-image'),
  aspectRatio: z
    .enum(['original', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'])
    .default('original'),
  imageSize: z.enum(['1K', '2K', '4K']).optional(),
});

const adminSettingsSchema = z.object({
  defaultProvider: z.literal('gemini').default('gemini'),
  defaultChatModel: z.enum(['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-neon']),
  defaultImageModel: z.enum(['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3']),
  maintenanceMode: z.boolean(),
});

const testProviderSchema = z.object({
  provider: z.literal('gemini').default('gemini'),
  model: z.enum(['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-neon']).optional(),
});

const ttsRequestSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  lang: z.enum(['ar', 'en']).optional(),
  dialect: z.enum(['ar-EG', 'ar-SA', 'en-US']).optional(),
  voice: z.enum(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']).optional(),
});

const voiceChatRequestSchema = z.object({
  audioBase64: z.string().min(1).max(15_000_000),
  audioMimeType: z.string().min(1).max(80).default('audio/webm'),
  model: z.string().max(80).optional(),
  userMemory: z.array(z.string().max(240)).max(25).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .max(20)
    .optional(),
});

const generateAgentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(5).max(2000),
  tone: z.string().trim().min(2).max(60),
  enableSearch: z.boolean().default(false),
});

const agentChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(20_000),
});

const agentChatSchema = z.object({
  agentId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  systemInstruction: z.string().min(5).max(15_000),
  enableSearch: z.boolean().default(false),
  messages: z.array(agentChatMessageSchema).min(1).max(50),
});

// Public health & provider status routes
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'NOVA AI',
    geminiConfigured: isProviderConfigured('gemini'),
    maintenanceMode: runtimeSettings.maintenanceMode,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/providers', (_req: Request, res: Response) => {
  res.json({
    providers: getProvidersStatus(),
    defaults: runtimeSettings,
  });
});

// Streaming Chat endpoint (SSE)
app.post('/api/chat', chatLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (runtimeSettings.maintenanceMode && !req.user?.isAdmin) {
    res.status(503).json({ error: 'NOVA AI is temporarily in maintenance mode. Please try again shortly.' });
    return;
  }

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat request payload.', details: parsed.error.issues[0]?.message });
    return;
  }

  const { model, thinkingLevel, userMemory, voiceMode, messages } = parsed.data;

  // Validate attachments MIME types
  for (const msg of messages) {
    if (msg.attachments) {
      for (const att of msg.attachments) {
        if (!ALLOWED_UPLOAD_MIME_TYPES.has(att.mimeType)) {
          res.status(400).json({ error: `Unsupported attachment format: ${att.mimeType}` });
          return;
        }
      }
    }
  }

  metrics.chatRequests += 1;
  markActivity();

  const abortController = new AbortController();
  const timeoutHandle = setTimeout(() => abortController.abort(), 120_000);

  req.on('close', () => {
    clearTimeout(timeoutHandle);
    abortController.abort();
  });

  // Set up zero-buffering SSE headers for instant streaming delivery
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, payload: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    }
  };

  sendEvent('meta', { provider: 'gemini', model });

  try {
    await streamChatCompletion({
      model,
      thinkingLevel,
      userMemory,
      voiceMode,
      messages,
      signal: abortController.signal,
      onDelta: (text) => sendEvent('delta', { text }),
    });
    sendEvent('done', { ok: true });
  } catch (err) {
    metrics.chatErrors += 1;
    const formatted = formatApiErrorMessage(err);
    recordServerError('chat', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    sendEvent('error', { status: formatted.status, error: formatted.message });
  } finally {
    clearTimeout(timeoutHandle);
    if (!res.writableEnded) res.end();
  }
});

// Natural Arabic & English Speech Synthesis (Gemini TTS WAV)
app.post('/api/tts', ttsLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (runtimeSettings.maintenanceMode && !req.user?.isAdmin) {
    res.status(503).json({ error: 'NOVA Voice is temporarily in maintenance mode.' });
    return;
  }

  const parsed = ttsRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid TTS request payload.', details: parsed.error.issues[0]?.message });
    return;
  }

  try {
    const result = await synthesizeGeminiSpeech(parsed.data);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    const formatted = formatApiErrorMessage(err);
    recordServerError('tts', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// End-to-End Real Voice Chat Pipeline (Audio -> Transcription -> Gemini Chat -> TTS Audio)
app.post('/api/voice-chat', voiceChatLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (runtimeSettings.maintenanceMode && !req.user?.isAdmin) {
    res.status(503).json({ error: 'NOVA Voice is temporarily in maintenance mode.' });
    return;
  }

  const parsed = voiceChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid voice chat request.', details: parsed.error.issues[0]?.message });
    return;
  }

  try {
    const result = await processVoiceChatPipeline(parsed.data);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    const formatted = formatApiErrorMessage(err);
    recordServerError('tts', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Snap-to-Solve: Instant Homework & Study Page Camera Solver
app.post('/api/snap-solve', generalApiLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (runtimeSettings.maintenanceMode && !req.user?.isAdmin) {
    res.status(503).json({ error: 'NOVA Snap-to-Solve is temporarily in maintenance mode.' });
    return;
  }

  const parsed = snapSolveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid snap-solve request.', details: parsed.error.issues[0]?.message });
    return;
  }

  try {
    const result = await solveSnapHomework(parsed.data);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    const formatted = formatApiErrorMessage(err);
    recordServerError('chat', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// AI Agent Builder: Synthesize custom agent system instruction using Gemini (authenticated only)
app.post('/api/agents/generate', agentGenerateLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'يجب تسجيل الدخول أولاً لاستخدام صانع الوكلاء.' });
    return;
  }
  if (runtimeSettings.maintenanceMode && !req.user.isAdmin) {
    res.status(503).json({ error: 'صانع الوكلاء في وضع الصيانة مؤقتاً.' });
    return;
  }

  const parsed = generateAgentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات غير صالحة لإنشاء الوكيل.', details: parsed.error.issues[0]?.message });
    return;
  }

  try {
    const instruction = await generateAgentSystemInstruction(parsed.data);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ systemInstruction: instruction });
  } catch (err) {
    const formatted = formatApiErrorMessage(err);
    recordServerError('agent_gen', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Live Public Agent Chat (usable anonymously by website visitors / embedded iframes)
app.post('/api/agents/chat', agentChatLimiter, async (req: Request, res: Response) => {
  if (runtimeSettings.maintenanceMode) {
    res.status(503).json({ error: 'خدمة الوكلاء الذكية في وضع الصيانة مؤقتاً.' });
    return;
  }

  const parsed = agentChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'طلب محادثة غير صالح.', details: parsed.error.issues[0]?.message });
    return;
  }

  // Enforce 30-day agent expiration lock against Firestore
  if (parsed.data.agentId) {
    try {
      const projectId = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0047071511';
      const databaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-0d9f71b9-738f-4af1-bf1f-4d80c93e6829';
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/agents/${encodeURIComponent(parsed.data.agentId)}`;
      const docRes = await fetch(docUrl, { signal: AbortSignal.timeout(6000) });
      if (docRes.ok) {
        const docJson = (await docRes.json()) as {
          fields?: {
            expiresAt?: { integerValue?: string; doubleValue?: number; timestampValue?: string };
          };
        };
        const rawExp = docJson.fields?.expiresAt;
        let expiresAtMs: number | undefined;
        if (rawExp?.integerValue) expiresAtMs = Number(rawExp.integerValue);
        else if (typeof rawExp?.doubleValue === 'number') expiresAtMs = rawExp.doubleValue;
        else if (rawExp?.timestampValue) expiresAtMs = Date.parse(rawExp.timestampValue);

        if (typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs) && Date.now() > expiresAtMs) {
          res.status(403).json({
            error: 'يجب عليك تجديد الوكيل ليعمل',
            expired: true,
            expiresAt: expiresAtMs,
          });
          return;
        }
      }
    } catch (expCheckErr) {
      console.warn('[AgentChat] Expiration lookup skipped due to transient error:', expCheckErr);
    }
  }

  try {
    const result = await chatWithAgent(parsed.data);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    const formatted = formatApiErrorMessage(err);
    recordServerError('agent_chat', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Genuine AI Image Generation
app.post('/api/images/generate', imageLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (runtimeSettings.maintenanceMode && !req.user?.isAdmin) {
    res.status(503).json({ error: 'NOVA Image Studio is temporarily in maintenance mode.' });
    return;
  }

  const parsed = generateImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image generation request.', details: parsed.error.issues[0]?.message });
    return;
  }

  metrics.imageGenerations += 1;
  markActivity();

  try {
    const result = await generateGeminiImage(parsed.data);
    res.json(result);
  } catch (err) {
    metrics.imageErrors += 1;
    const formatted = formatApiErrorMessage(err);
    recordServerError('image_gen', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Genuine AI Image-to-Image Editing with Facial Identity Preservation
app.post('/api/images/edit', imageLimiter, optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (runtimeSettings.maintenanceMode && !req.user?.isAdmin) {
    res.status(503).json({ error: 'NOVA Image Studio is temporarily in maintenance mode.' });
    return;
  }

  const parsed = editImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image edit request.', details: parsed.error.issues[0]?.message });
    return;
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(parsed.data.imageMimeType)) {
    res.status(400).json({
      error: `Unsupported image type (${parsed.data.imageMimeType}). Upload PNG, JPEG, or WebP.`,
    });
    return;
  }

  metrics.imageEdits += 1;
  markActivity();

  try {
    const result = await editGeminiImage(parsed.data);
    res.json(result);
  } catch (err) {
    metrics.imageErrors += 1;
    const formatted = formatApiErrorMessage(err);
    recordServerError('image_edit', formatted.message, { provider: 'gemini', statusCode: formatted.status });
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Verify current signed-in user's server-side admin role
app.get('/api/auth/session', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    authenticated: Boolean(req.user),
    user: req.user || null,
  });
});

// Admin endpoints (strictly protected by server-side RBAC)
app.get('/api/admin/overview', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  res.json({
    adminEmail: req.user?.email,
    metrics,
    providers: getProvidersStatus(),
    settings: runtimeSettings,
    logs: getRecentErrorLogs(),
  });
});

app.post('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const parsed = adminSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.', details: parsed.error.issues[0]?.message });
    return;
  }

  runtimeSettings.defaultProvider = parsed.data.defaultProvider as ProviderId;
  runtimeSettings.defaultChatModel = parsed.data.defaultChatModel;
  runtimeSettings.defaultImageModel = parsed.data.defaultImageModel;
  runtimeSettings.maintenanceMode = parsed.data.maintenanceMode;
  runtimeSettings.updatedAt = new Date().toISOString();

  res.json({ ok: true, settings: runtimeSettings });
});

app.post('/api/admin/test-provider', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = testProviderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid provider test request.' });
    return;
  }

  try {
    const result = await testGeminiConnection(parsed.data.model);
    res.json(result);
  } catch (err) {
    const formatted = formatApiErrorMessage(err);
    recordServerError('provider_test', formatted.message, {
      provider: 'gemini',
      statusCode: formatted.status,
    });
    res.json({ ok: false, latencyMs: 0, message: formatted.message });
  }
});

// Explicit PWA header rules for service worker and manifest
app.get('/sw.js', (_req, res, next) => {
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  next();
});

app.get('/manifest.json', (_req, res, next) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  next();
});

// Serve frontend via Vite middleware in development or static dist/ in production
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const srcAssetsDir = path.resolve(__dirname, 'dist', 'src', 'assets');
    if (fs.existsSync(srcAssetsDir)) {
      app.use('/src/assets', express.static(srcAssetsDir, { maxAge: '7d' }));
    }
    app.use(express.static(distDir, { index: false }));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NOVA AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NOVA AI server:', err);
  process.exit(1);
});
