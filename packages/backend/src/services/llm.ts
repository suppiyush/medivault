import { Ollama } from 'ollama';
import { env } from '../env.js';
import { retrieveGuidelines, formatGuidelines } from './rag.js';
import {
  analysisZ, ANALYSIS_SCHEMA, ANALYSIS_SYSTEM, buildAnalysisUser,
  VISION_SYSTEM, RECORD_TYPE_LABEL,
  vitalsZ, VITALS_SCHEMA, VITALS_SYSTEM, buildVitalsUser, VITAL_METRICS,
  dietZ, DIET_SCHEMA, DIET_SYSTEM, buildDietUser,
  EMERGENCY_SYSTEM, buildEmergencyUser,
  CHAT_SYSTEM, buildChatContext,
  type ReportAnalysis, type DietAdvice,
} from './prompts.js';

export type { ReportAnalysis, DietAdvice } from './prompts.js';

const client = new Ollama({ host: env.OLLAMA_BASE_URL });

// Larger context window so long reports aren't truncated and there's room for
// a detailed response (Ollama's default is small).
const NUM_CTX = 8192;
function genOpts(temperature: number) {
  return { temperature, num_ctx: NUM_CTX };
}

/**
 * Run a chat with JSON-Schema-constrained decoding, parse + validate with zod,
 * and retry once on failure. Returns null if both attempts fail validation.
 */
async function chatJSON<T>(
  model: string,
  system: string,
  user: string,
  schema: object,
  validate: (raw: unknown) => T,
  temperature = 0.1,
): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await client.chat({
      model,
      format: schema,
      options: { ...genOpts(temperature), num_predict: 1500 },
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: attempt === 0 ? user : `${user}\n\nReturn ONLY a valid JSON object matching the required schema.`,
        },
      ],
    });
    try {
      return validate(JSON.parse(res.message.content));
    } catch {
      /* fall through to retry */
    }
  }
  return null;
}

/** Plain (unstructured) chat helper for free-text tasks. */
async function plainChat(model: string, system: string, user: string, temperature: number): Promise<string> {
  const res = await client.chat({
    model,
    options: genOpts(temperature),
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  });
  return res.message.content;
}

/* ── 1. Medical report analysis ────────────────────────────────────────── */
export interface AnalyzeOptions {
  recordType: string;
  isImage?: boolean;
  imageBase64?: string;
}

/** Graceful summary for an imaging file when no vision model is configured. */
function imagingFallback(typeLabel: string, ocrText: string): ReportAnalysis {
  const detected = ocrText.trim() ? `\n\nText detected on the file: ${ocrText.trim().slice(0, 400)}` : '';
  const msg =
    `What this is: An imaging file (${typeLabel}).\n` +
    `Findings: The analysis model reads text only, so it cannot interpret the image itself — no findings can be extracted from the picture.\n` +
    `What it means: Medical images must be read by a radiologist or your doctor.\n` +
    `Next steps: Have a qualified clinician review this scan. (To enable automatic image reading, configure a vision model.)${detected}`;
  return { doctorSummary: msg, patientSummary: msg };
}

export async function analyzeReport(
  text: string,
  opts: AnalyzeOptions = { recordType: 'other' },
): Promise<ReportAnalysis> {
  const typeLabel = RECORD_TYPE_LABEL[opts.recordType] ?? RECORD_TYPE_LABEL.other;
  const meaningfulChars = text.replace(/\s+/g, '').length;
  // A picture with little/no extractable text = true imaging (not a scanned text report).
  const isImaging = !!opts.isImage && meaningfulChars < 120;

  if (isImaging) {
    if (env.OLLAMA_MODEL_VISION && opts.imageBase64) {
      try {
        const res = await client.chat({
          model: env.OLLAMA_MODEL_VISION,
          format: ANALYSIS_SCHEMA,
          options: { ...genOpts(0.1), num_predict: 1500 },
          messages: [
            { role: 'system', content: VISION_SYSTEM },
            { role: 'user', content: `This is a ${typeLabel}. Return the JSON summary.`, images: [opts.imageBase64] },
          ],
        });
        return analysisZ.parse(JSON.parse(res.message.content));
      } catch {
        /* vision model unavailable/failed — fall back to the graceful message */
      }
    }
    return imagingFallback(typeLabel, text);
  }

  const result = await chatJSON(
    env.OLLAMA_MODEL_ANALYZE, ANALYSIS_SYSTEM, buildAnalysisUser(text, typeLabel),
    ANALYSIS_SCHEMA, (r) => analysisZ.parse(r), 0.1,
  );
  if (result) return result;
  // Fallback: a single best-effort summary used for both views.
  const fb = (await plainChat(env.OLLAMA_MODEL_ANALYZE, ANALYSIS_SYSTEM, buildAnalysisUser(text, typeLabel), 0.1)).trim();
  return { doctorSummary: fb, patientSummary: fb };
}

/* ── 1b. Extract numeric vitals/labs from a report ─────────────────────── */
export interface ExtractedVital {
  metric: (typeof VITAL_METRICS)[number];
  value: number;
  unit?: string;
}

export async function extractVitals(text: string): Promise<ExtractedVital[]> {
  if (text.replace(/\s+/g, '').length < 30) return [];
  const result = await chatJSON(
    env.OLLAMA_MODEL_ANALYZE, VITALS_SYSTEM, buildVitalsUser(text),
    VITALS_SCHEMA, (r) => vitalsZ.parse(r), 0.1,
  );
  // De-dupe by metric (keep first), drop absurd values.
  const seen = new Set<string>();
  return (result?.vitals ?? []).filter((v) => {
    if (seen.has(v.metric) || !Number.isFinite(v.value)) return false;
    seen.add(v.metric);
    return true;
  });
}

/* ── 2. Personalized diet advice (RAG-grounded) ────────────────────────── */
export async function getDietAdvice(
  reportText: string,
  patientAge: number | null,
  patientGender: string | null,
): Promise<DietAdvice> {
  const profileInfo = [
    patientAge ? `Age: ${patientAge}` : null,
    patientGender ? `Gender: ${patientGender}` : null,
  ].filter(Boolean).join(', ');

  const guidelines = formatGuidelines(await retrieveGuidelines(reportText, 3));

  const result = await chatJSON(
    env.OLLAMA_MODEL_DIET, DIET_SYSTEM, buildDietUser(reportText, profileInfo, guidelines),
    DIET_SCHEMA, (r) => dietZ.parse(r), 0.2,
  );
  return result ?? { eat: [], avoid: [], summary: 'Could not generate structured diet advice — please try again.' };
}

/* ── 3. Emergency clinical handoff ─────────────────────────────────────── */
export async function summarizeEmergency(reportContext: string, conditions: string[]): Promise<string> {
  return (await plainChat(
    env.OLLAMA_MODEL_ANALYZE, EMERGENCY_SYSTEM, buildEmergencyUser(reportContext, conditions), 0.2,
  )).trim();
}

/* ── 4. Dietary chat assistant (RAG-grounded) ──────────────────────────── */
export async function chatDietReply(
  question: string,
  context: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
): Promise<string> {
  const guidelines = formatGuidelines(await retrieveGuidelines(question, 3));

  const res = await client.chat({
    model: env.OLLAMA_MODEL_DIET,
    options: genOpts(0.3),
    messages: [
      { role: 'system', content: CHAT_SYSTEM },
      { role: 'system', content: buildChatContext(context, guidelines) },
      ...history.slice(-6),
      { role: 'user', content: question },
    ],
  });
  return res.message.content.trim();
}
