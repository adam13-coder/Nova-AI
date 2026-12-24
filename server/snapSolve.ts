import { getGeminiClient } from './providers.ts';
import { buildSystemInstruction } from './identity.ts';

export interface SnapSolveResult {
  status: 'solved' | 'retake_needed';
  retake_message?: string;
  detected_question_label: string;
  extracted_text: string;
  instant_answer: string;
  step_by_step: string[];
  attempt_feedback?: string;
}

const SNAP_SOLVE_INSTRUCTION = `You are the Snap-to-Solve AI Study & Homework Solver in NOVA AI, specialized in mathematics, physics, chemistry, biology, grammar, languages, and general school curricula in both Arabic and English.

MANDATORY RULES & RESPONSIBILITIES:
1. QUALITY GATE & RETAKE REQUEST:
   - First evaluate image clarity, lighting, and framing.
   - If the exercise or question is excessively blurry, out-of-focus, too dark, or crucial parts of the problem text/numbers are cut off, do NOT guess or invent numbers.
   - Set status to "retake_needed", and provide a friendly, direct retake_message in Arabic or English matching the document language (for example: "قرب أكتر على السؤال" or "التقط صورة أقرب وأوضح للسؤال").

2. MULTI-QUESTION DISAMBIGUATION:
   - If multiple questions or exercises remain in the captured frame, identify and isolate the single clearest/primary question (or the exercise circled/highlighted on the page).
   - Set detected_question_label to clearly identify the question (e.g. "سؤال 3 (ب)", "Exercise 4", "المسألة الرياضية").

3. MULTILINGUAL & STEM OCR:
   - Accurately extract all printed text, handwritten notes, fractions, square roots, exponents, chemical formulas, geometry values, and units into extracted_text.
   - Maintain exact notation in Arabic (e.g., س، ص، ع، جتا، جا، ظا) or English (x, y, sin, cos).

4. VERIFIED SOLVING & ERROR SPOTTING:
   - Solve the problem carefully from first principles. Verify all operations, signs, and units before committing to the final answer.
   - If student handwriting or a prior handwritten attempt is visible in the photo, analyze it:
     - If correct, acknowledge that in attempt_feedback.
     - If there is a mistake, point out the exact step where the error happened and give a brief, constructive reason in attempt_feedback.
     - If no handwritten attempt is present, leave attempt_feedback empty.

5. ULTRA-FAST DUAL-MODE OUTPUT GENERATION:
   - Provide an instant_answer: A clear, definitive, highlighted final answer or solution (e.g. "x = 5" or "الناتج النهائي = 24 سم²" or the correct multiple choice option letter + text). Keep it direct for immediate verification.
   - Provide a step_by_step list: Clean, numbered, pedagogical steps showing each transition, formula, substitution, and conclusion in an easy-to-read style for students.
   - Respond in Arabic if the study page is in Arabic, or English if in English.`;

export async function solveSnapHomework(params: {
  imageBase64: string;
  mimeType: string;
  language?: string;
  userMemory?: string[];
}): Promise<SnapSolveResult> {
  const ai = getGeminiClient();
  const safeMime = params.mimeType || 'image/jpeg';
  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, '');

  const systemInstruction = [
    buildSystemInstruction({ userMemory: params.userMemory }),
    SNAP_SOLVE_INSTRUCTION,
  ].join('\n\n');

  // Fast execution with 1 immediate retry on transient network error
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const interaction = (await ai.interactions.create({
        model: 'gemini-2.5-flash',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: 'Analyze this homework, textbook exercise, or study worksheet. Follow the quality gate, extract the question, solve it with full verification, and return the structured JSON result.',
          },
        ],
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              status: {
                type: 'string',
                description: "Must be 'solved' or 'retake_needed'.",
              },
              retake_message: {
                type: 'string',
                description: "Friendly retake advice if image is illegible or cut off (e.g., 'قرب أكتر على السؤال'). Empty if solved.",
              },
              detected_question_label: {
                type: 'string',
                description: "Short label identifying the question (e.g., 'سؤال 4', 'Exercise 2', 'مسألة الهندسة').",
              },
              extracted_text: {
                type: 'string',
                description: "Full OCR extraction of the question and formulas.",
              },
              instant_answer: {
                type: 'string',
                description: "The concise, clear final answer for instant checking.",
              },
              step_by_step: {
                type: 'array',
                items: { type: 'string' },
                description: "Numbered pedagogical steps explaining how to solve the problem.",
              },
              attempt_feedback: {
                type: 'string',
                description: "Feedback on any student handwriting attempt spotted in the image. Empty if none.",
              },
            },
            required: [
              'status',
              'detected_question_label',
              'extracted_text',
              'instant_answer',
              'step_by_step',
            ],
          },
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      } as Parameters<typeof ai.interactions.create>[0])) as unknown as {
        output_text?: string;
      };

      const rawJson = interaction.output_text?.trim() || '';
      if (!rawJson) {
        throw new Error('Gemini returned an empty response for snap-to-solve.');
      }

      const parsed = JSON.parse(rawJson) as SnapSolveResult;
      return {
        status: parsed.status === 'retake_needed' ? 'retake_needed' : 'solved',
        retake_message: parsed.retake_message?.trim() || (parsed.status === 'retake_needed' ? 'قرب أكتر على السؤال' : undefined),
        detected_question_label: parsed.detected_question_label?.trim() || 'التمرين الدراسي',
        extracted_text: parsed.extracted_text?.trim() || '',
        instant_answer: parsed.instant_answer?.trim() || '',
        step_by_step: Array.isArray(parsed.step_by_step) ? parsed.step_by_step.filter(Boolean) : [],
        attempt_feedback: parsed.attempt_feedback?.trim() || undefined,
      };
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 450));
      }
    }
  }

  throw lastError || new Error('Failed to solve homework photo.');
}
