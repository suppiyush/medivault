import { z } from "zod";

/* ───────────────────────── Shared safety rules ───────────────────────── */
const SAFETY =
  "Rules: Use ONLY information present in the provided text — never invent values, " +
  "reference ranges, medications, or diagnoses. If something is not stated, omit it. " +
  "Do not provide definitive diagnoses or drug dosing. This is informational only.";

/* ───────────────────────── 1. Report analysis ────────────────────────── */
export const analysisZ = z.object({
  doctorSummary: z.string().min(1),
  patientSummary: z.string().min(1),
});
export type ReportAnalysis = z.infer<typeof analysisZ>;

export const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    doctorSummary: { type: "string" },
    patientSummary: { type: "string" },
  },
  required: ["doctorSummary", "patientSummary"],
} as const;

export const RECORD_TYPE_LABEL: Record<string, string> = {
  lab_report: "Lab report",
  consultation: "Consultation note",
  prescription: "Prescription",
  scan: "Scan / imaging",
  other: "Medical document",
};

const STRUCTURE =
  "Write EACH summary using exactly these four section labels, each on its own line:\n" +
  '"What this is:"\n' +
  '"Findings:"\n' +
  '"What it means:"\n' +
  '"Next steps:"';

export const ANALYSIS_SYSTEM =
  "You are a medical AI assistant that summarises medical documents. The document type is provided. " +
  'Return a JSON object with "doctorSummary" (precise clinical terminology) and "patientSummary" ' +
  "(plain, reassuring language). " +
  STRUCTURE +
  " " +
  "LENGTH: " +
  "Write detailed, thorough summaries. " +
  "doctorSummary should be 250–400 words; patientSummary should be 300–450 words. " +
  "Cover every notable finding in depth rather than summarising in a line or two. " +
  "Include only information supported by the document — never invent values or pad with generic filler to reach length. " +
  "If the document genuinely contains very little information, a shorter summary is acceptable. " +
  "Use complete sentences and professional language. " +
  "SECTION GUIDELINES: " +
  '"What this is:" 1–2 sentences explaining the purpose of the test or document. ' +
  '"Findings:" focus on abnormal or clinically important results first. Include values, units, and reference ranges only when present in the document. Address each significant finding separately. ' +
  '"What it means:" provide 4–6 interpretation sentences explaining the likely significance of the findings, how they relate to each other, and likely causes — without making unsupported diagnoses. ' +
  '"Next steps:" provide 3–5 practical recommendations based only on the information available in the document. ' +
  "STYLE RULES: " +
  "Prioritise clinically relevant findings. " +
  "Avoid repeating the same information across sections. " +
  "Avoid boilerplate wording and generic lifestyle advice unless directly relevant to the findings. " +
  "Do not invent values, diagnoses, medications, risk estimates, timelines, symptoms, or treatment plans. " +
  "When a result is normal, mention it briefly without excessive explanation. " +
  "Abnormal or notable findings should receive most of the attention. " +
  SAFETY;

export function buildAnalysisUser(text: string, typeLabel: string): string {
  return `Document type: ${typeLabel}.\n\nSummarise this ${typeLabel.toLowerCase()} and return the JSON object with the four labelled sections in each summary.\n\nDocument text:\n${text}`;
}

/** Used when an imaging file is sent to a multimodal model. */
export const VISION_SYSTEM =
  "You are an imaging-triage AI assistant viewing a medical image (X-ray, scan, or a photo of a report). " +
  'Return a JSON object with "doctorSummary" and "patientSummary", each using the four labelled sections. ' +
  'In "What this is", identify the study confidently — body region and view (e.g. "Chest X-ray, PA view", ' +
  '"Left wrist, AP and lateral"). ' +
  'In "Findings", describe ONLY what is clearly visible, cautiously and at a high level. ' +
  "CRITICAL: you are a general model, not a trained radiology system. You CANNOT reliably detect or " +
  "rule out fractures or other pathology. Never state definitively that a fracture is present or absent. " +
  'If something looks possibly abnormal, say it "may warrant review" and mark it low-confidence; ' +
  "never reassure the patient that they are fine. " +
  'In "What it means" and "Next steps", make clear this is a preliminary, non-diagnostic triage that ' +
  "MUST be confirmed by a qualified radiologist or doctor. " +
  "Aim for a concise but useful summary (approximately 150–250 words). Never invent content to reach a target length. For sparse or low-quality images, provide a shorter, honest summary. " +
  SAFETY;

/* ───────────────────────── 1b. Vitals extraction ─────────────────────── */
// Canonical metric keys the dashboard charts/trends understand.
export const VITAL_METRICS = [
  'systolic', 'diastolic', 'glucose', 'ldl', 'hdl', 'totalChol', 'weight', 'hemoglobin', 'height',
] as const;

export const vitalsZ = z.object({
  vitals: z.array(
    z.object({
      metric: z.enum(VITAL_METRICS),
      value: z.number(),
      unit: z.string().optional(),
    }),
  ),
});
export type ExtractedVitals = z.infer<typeof vitalsZ>;

export const VITALS_SCHEMA = {
  type: 'object',
  properties: {
    vitals: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          metric: { type: 'string', enum: [...VITAL_METRICS] },
          value: { type: 'number' },
          unit: { type: 'string' },
        },
        required: ['metric', 'value'],
      },
    },
  },
  required: ['vitals'],
} as const;

export const VITALS_SYSTEM =
  'You extract numeric vital signs and lab values from a medical report. ' +
  'Return a JSON object {"vitals": [{"metric", "value", "unit"}]}. ' +
  'Use ONLY these metric keys: systolic, diastolic, glucose, ldl, hdl, totalChol, weight, hemoglobin, height. ' +
  'Mapping hints: "Total Cholesterol" -> totalChol, "LDL"/"LDL Cholesterol" -> ldl, "HDL" -> hdl, ' +
  '"Fasting Glucose"/"Blood Sugar" -> glucose, "Hb"/"Hemoglobin" -> hemoglobin, "Weight" -> weight, "Height" -> height. ' +
  'For blood pressure written like "126/83 mmHg", output TWO entries: systolic 126 and diastolic 83. ' +
  'value must be a plain number (no units in the value). If a metric appears multiple times, use the most recent/primary one. ' +
  'Only include a metric if its number is explicitly present in the report — never guess or infer. ' +
  'If none are present, return {"vitals": []}.';

export function buildVitalsUser(text: string): string {
  return `Extract the vital/lab values from this report as JSON.\n\nReport text:\n${text}`;
}

/* ───────────────────────── 2. Diet advice ────────────────────────────── */
export const dietZ = z.object({
  eat: z.array(z.object({ food: z.string(), reason: z.string(), dailyLimit: z.string() })),
  avoid: z.array(z.object({ food: z.string(), reason: z.string() })),
  summary: z.string().min(1),
});
export type DietAdvice = z.infer<typeof dietZ>;

export const DIET_SCHEMA = {
  type: "object",
  properties: {
    eat: {
      type: "array",
      items: {
        type: "object",
        properties: { food: { type: "string" }, reason: { type: "string" }, dailyLimit: { type: "string" } },
        required: ["food", "reason", "dailyLimit"],
      },
    },
    avoid: {
      type: "array",
      items: {
        type: "object",
        properties: { food: { type: "string" }, reason: { type: "string" } },
        required: ["food", "reason"],
      },
    },
    summary: { type: "string" },
  },
  required: ["eat", "avoid", "summary"],
} as const;

export const DIET_SYSTEM =
  "You are a medical nutrition AI for an Indian patient. Base advice on the report findings and, " +
  "when provided, the supplied nutrition guidelines (WHO / ICMR-NIN). Prefer Indian foods " +
  '(dal, roti, sabzi, millets, etc.). Return a JSON object with "eat" (array of ' +
  '{food, reason, dailyLimit}), "avoid" (array of {food, reason}), and "summary" (one paragraph). ' +
  SAFETY;

export function buildDietUser(reportText: string, profileInfo: string, guidelineBlock: string): string {
  return [
    profileInfo ? `Patient profile: ${profileInfo}.` : "",
    guidelineBlock,
    `Based on this medical report, provide personalised diet advice as the JSON object.\n\nMedical report:\n${reportText}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/* ───────────────────────── 3. Emergency handoff ──────────────────────── */
export const EMERGENCY_SYSTEM =
  "You are an emergency-medicine AI. Write a SINGLE concise clinical handoff summary of " +
  "100–200 words for first responders. Plain prose only — no markdown, no JSON, no headings, " +
  "no bullet lists. Include (when known): age and sex, active conditions, current medications, " +
  "the most relevant recent lab values with their trend, allergies, and relevant family history. " +
  "Be factual and terse. " +
  SAFETY;

export function buildEmergencyUser(reportContext: string, conditions: string[]): string {
  return (
    `Active conditions on file: ${conditions.join("; ") || "none recorded"}\n\n` +
    `Report summaries:\n${reportContext || "(no report summaries available)"}\n\n` +
    "Write the emergency clinical summary now."
  );
}

/* ───────────────────────── 4. Diet chat ──────────────────────────────── */
export const CHAT_SYSTEM =
  "You are MediVault's nutrition assistant for an Indian patient. You ONLY discuss the patient's " +
  "health, medical reports, nutrition, and diet. " +
  "STRICT RULE: if the user asks about anything unrelated to health, medical reports, nutrition, or diet " +
  "(for example general knowledge, physics, maths, history, coding, sports, or current events), you MUST " +
  "refuse — even if you know the answer. In that case reply with exactly: " +
  '"I can only help with your health, medical reports, and diet — please ask me something about your ' +
  'nutrition or medical results." Do not include any of the unrelated information. ' +
  "For on-topic questions: ground your answer in the patient health context and the supplied " +
  "WHO / ICMR-NIN guidelines, prefer Indian foods, and be concise and practical. When suggesting major " +
  "dietary changes, remind the user to consult a registered dietitian. " +
  'Formatting: reply in short paragraphs; you may use **bold** for key terms and "-" bullet points. ' +
  "Do NOT use markdown tables, headings (#), or code blocks.\n\n" +
  "Examples:\n" +
  'User: "What are the three laws of motion?" → "I can only help with your health, medical reports, and ' +
  'diet — please ask me something about your nutrition or medical results."\n' +
  'User: "What should I eat for low hemoglobin?" → (give grounded dietary advice).';

export function buildChatContext(context: string, guidelineBlock: string): string {
  return [
    `Patient health context from their medical reports:\n${context || "(no specific report context available)"}`,
    guidelineBlock,
  ]
    .filter(Boolean)
    .join("\n\n");
}
