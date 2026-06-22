import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  MINIO_ENDPOINT: z.string().min(1),
  MINIO_PORT: z.coerce.number().int().positive(),
  MINIO_USE_SSL: z.string().transform(v => v === 'true').default('false'),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: z.string().default('medivault-records'),
  OLLAMA_BASE_URL: z.string().url().default('http://localhost:11434'),
  // Instruct model for structured/reasoning tasks (analysis, diet, emergency, chat).
  OLLAMA_MODEL_ANALYZE: z.string().default('qwen2.5:7b-instruct'),
  OLLAMA_MODEL_DIET: z.string().default('qwen2.5:7b-instruct'),
  // Embedding model used for RAG grounding of diet advice / chat.
  OLLAMA_MODEL_EMBED: z.string().default('nomic-embed-text'),
  // Optional multimodal model for reading scan/X-ray IMAGES (e.g. 'llava', 'medgemma').
  // Empty = imaging files get a graceful "needs a radiologist" summary instead.
  OLLAMA_MODEL_VISION: z.string().default(''),
  // Set to 'false' to disable guideline retrieval (RAG) entirely.
  RAG_ENABLED: z.string().transform(v => v !== 'false').default('true'),
  PORT: z.coerce.number().int().positive().default(3001),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
