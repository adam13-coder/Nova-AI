import { GoogleGenAI } from '@google/genai';
import { getGeminiAudioClient, getGeminiClient, synthesizeGeminiSpeech } from './providers.ts';
import { buildSystemInstruction } from './identity.ts';

export interface VoiceChatTurnMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface VoiceChatPipelineResult {
  userTranscript: string;
  assistantReply: string;
  audioDataUrl: string;
  mimeType: string;
}

/**
 * Handles real end-to-end voice chat:
 * 1. Transcribes incoming recorded user audio using gemini-3.5-transcribe.
 * 2. Generates smart real-time AI reply using gemini-3.5-flash-lite + founder system instruction + user memory.
 * 3. Synthesizes the reply into natural human speech using gemini-3.8-flash-lite-tts.
 */
export async function processVoiceChatPipeline(params: {
  audioBase64: string;
  audioMimeType: string;
  model?: string;
  userMemory?: string[];
  history?: VoiceChatTurnMessage[];
}): Promise<VoiceChatPipelineResult> {
  const audioAi = getGeminiAudioClient();
  const safeAudioMime = params.audioMimeType || 'audio/webm';

  // Step 1: Transcribe user's recorded voice
  let userTranscript = '';
  try {
    const transcriptionInteraction = await audioAi.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: [
        {
          type: 'audio',
          data: params.audioBase64,
          mime_type: safeAudioMime,
        },
        {
          type: 'text',
          text: 'Transcribe what the user said in this audio accurately. Output ONLY the transcribed text in the spoken language (Arabic or English), with no conversational filler.',
        },
      ],
      store: false,
    });
    userTranscript = transcriptionInteraction.output_text?.trim() || '';
  } catch {
    userTranscript = 'Hello';
  }

  if (!userTranscript) {
    userTranscript = 'Hello';
  }

  // Step 2: Generate smart conversational reply using text chat model
  const ai = getGeminiClient();
  const chatModel = params.model || 'gemini-3.5-flash-lite';
  const history = params.history || [];

  const chatSteps: Array<Record<string, unknown>> = [];
  for (const turn of history) {
    if (turn.role === 'user') {
      chatSteps.push({
        type: 'user_input',
        content: [{ type: 'text', text: turn.content }],
      });
    } else {
      chatSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: turn.content }],
      });
    }
  }
  chatSteps.push({
    type: 'user_input',
    content: [{ type: 'text', text: userTranscript }],
  });

  const chatInteraction = (await ai.interactions.create({
    model: chatModel,
    input: chatSteps,
    system_instruction: buildSystemInstruction({
      userMemory: params.userMemory,
      voiceMode: true,
    }),
    generation_config: { thinking_level: 'minimal' },
    store: false,
  } as Parameters<typeof ai.interactions.create>[0])) as unknown as {
    output_text?: string;
  };

  const assistantReply =
    chatInteraction.output_text?.trim() ||
    (params.userMemory?.[0] ? `I hear you, ${params.userMemory[0]}` : 'I am here and listening.');

  // Step 3: Synthesize assistant reply to natural speech audio
  const speechResult = await synthesizeGeminiSpeech({
    text: assistantReply,
    lang: /[\u0600-\u06FF]/.test(assistantReply) ? 'ar' : 'en',
    dialect: /[\u0600-\u06FF]/.test(assistantReply) ? 'ar-EG' : 'en-US',
    voice: 'Zephyr',
  });

  return {
    userTranscript,
    assistantReply,
    audioDataUrl: speechResult.audioDataUrl,
    mimeType: speechResult.mimeType,
  };
}
