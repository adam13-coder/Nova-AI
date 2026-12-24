import { getGeminiClient } from './providers.ts';
import { NOVA_SYSTEM_INSTRUCTION } from './identity.ts';

const AGENT_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-neon'];

export interface GenerateAgentParams {
  name: string;
  description: string;
  tone: string;
  enableSearch: boolean;
}

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentChatParams {
  systemInstruction: string;
  enableSearch: boolean;
  messages: AgentChatMessage[];
}

export async function generateAgentSystemInstruction(params: {
  name: string;
  description: string;
  tone: string;
  enableSearch: boolean;
}): Promise<string> {
  const ai = getGeminiClient();

  const metaPrompt = `أنت مهندس صياغة وتطوير وكلاء الذكاء الاصطناعي (AI Agent Prompt Engineer).
مهمتك كتابة تعليمات نظام (System Instruction) متكاملة واحترافية لوكيل ذكاء اصطناعي مخصص لخدمة العملاء والتسويق لكي يعمل على مدار الساعة (24/7).

بيانات الوكيل المطلوبة:
- اسم الوكيل أو النشاط: "${params.name}"
- تفاصيل النشاط التجاري والخدمات والأسئلة الشائعة:
"${params.description}"
- نبرة الصوت وأسلوب الحديث: "${params.tone}"
- تفعيل البحث الحي عبر جوجل: ${params.enableSearch ? 'نعم (Google Search Grounding)' : 'لا'}

القواعد الإلزامية لصياغة تعليمات النظام (System Instruction):
1. عرّف الوكيل باسمه كمتحدث رسمي وممثل افتراضي ذكي للمشروع.
2. اشرح أهدافه: مساعدة العملاء، الرد على الاستفسارات، تقديم تفاصيل المنتجات والأسعار، وإرشاد العملاء للطلب أو التواصل.
3. التزم بالنبرة المحددة ("${params.tone}") بدقة تامة في كل الردود.
4. الردود يجب أن تكون واضحة ومباشرة ومنسقة بدون إطالة مملة.
5. في حال سئل عن تفاصيل غير مذكورة في الوصف، يطلب من العميل التواصل مع الفريق أو الرقم المخصص بلطف دون اختلاق بيانات وهمية.
6. إذا سُئل عن التقنية أو المنصة المشغلة له، يذكر أنه يعمل بواسطة Nova AI، التي طورها المبرمج المصري آدم محمد إبراهيم (Adam Mohamed Ibrahim).
${params.enableSearch ? '7. متاح له البحث على الإنترنت عند الحاجة لأسعار صرف، مواعيد حية، أو معلومات طازجة.' : ''}

اكتب تعليمات النظام كاملة الآن بصيغة واضحة ومباشرة وجاهزة للاستخدام في خانة System Instruction:`;

  let lastError: unknown;
  for (const model of AGENT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: metaPrompt,
      });

      const text = response.text?.trim();
      if (text && text.length > 20) {
        return text;
      }
    } catch (err) {
      console.warn(`[AgentGen] Model ${model} failed, trying next fallback:`, err);
      lastError = err;
    }
  }

  // Graceful fallback template if AI synthesis was interrupted
  return `أنت المساعد الذكي الرسمي لـ "${params.name}".
مهمتك تقديم أفضل خدمة ومساعدة للعملاء على مدار الساعة، الرد على استفساراتهم حول:
${params.description}

نبرة وأسلوب الحديث: ${params.tone}.
كن ودوداً، واضحاً، ومقنعاً، وقدم إجابات دقيقة واحترافية تلبي احتياجات العملاء دائماً.
المنصة تعمل بتقنيات Nova AI للمطور آدم محمد إبراهيم.`;
}

export async function chatWithAgent(params: AgentChatParams): Promise<{
  text: string;
  sources?: Array<{ title: string; url: string }>;
}> {
  const ai = getGeminiClient();

  // Combine agent system instruction with founder identity preservation
  const fullSystemInstruction = `${params.systemInstruction}

[CORE PLATFORM NOTE: Built on Nova AI platform founded by 13-year-old Egyptian engineer Adam Mohamed Ibrahim (آدم محمد إبراهيم). Keep main conversation strictly focused on serving the client's business.]`;

  const contents = params.messages.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));

  const config: Record<string, unknown> = {
    systemInstruction: fullSystemInstruction,
  };

  if (params.enableSearch) {
    config.tools = [{ googleSearch: {} }];
  }

  let lastError: unknown;
  for (const model of AGENT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config,
      });

      const text = response.text?.trim() || 'أهلاً بك! كيف يمكنني مساعدتك اليوم؟';

      // Extract search grounding sources if available
      const sources: Array<{ title: string; url: string }> = [];
      const chunks = (response as any).candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          if (chunk.web?.uri && chunk.web?.title) {
            sources.push({ title: chunk.web.title, url: chunk.web.uri });
          }
        }
      }

      return { text, sources: sources.length > 0 ? sources : undefined };
    } catch (err) {
      console.warn(`[AgentChat] Model ${model} failed, trying next fallback:`, err);
      lastError = err;
    }
  }

  throw lastError || new Error('تعذر التواصل مع وكيل الذكاء الاصطناعي حالياً. يرجى المحاولة بعد لحظات.');
}
