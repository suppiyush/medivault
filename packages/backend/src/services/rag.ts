import { Ollama } from 'ollama';
import { env } from '../env.js';
import { GUIDELINES, type GuidelineChunk } from './guidelines.js';

/**
 * Tiny in-memory RAG over the curated guideline corpus.
 * - On first use, each guideline chunk is embedded via Ollama and cached.
 * - retrieveGuidelines() embeds the query and returns the top-k chunks by
 *   cosine similarity, to be injected into the prompt for grounding.
 * - Fully graceful: if the embedding model isn't available (or RAG is disabled),
 *   it silently returns [] and the caller proceeds ungrounded.
 */

const client = new Ollama({ host: env.OLLAMA_BASE_URL });

interface EmbeddedChunk extends GuidelineChunk { vec: number[]; }

let cache: EmbeddedChunk[] | null = null;
let initPromise: Promise<EmbeddedChunk[]> | null = null;
let disabled = !env.RAG_ENABLED;

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

async function embed(text: string): Promise<number[]> {
  const res = await client.embeddings({ model: env.OLLAMA_MODEL_EMBED, prompt: text });
  return res.embedding;
}

async function ensureIndex(): Promise<EmbeddedChunk[]> {
  if (cache) return cache;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const embedded: EmbeddedChunk[] = [];
    for (const g of GUIDELINES) {
      embedded.push({ ...g, vec: await embed(`${g.title}\n${g.text}`) });
    }
    cache = embedded;
    return embedded;
  })();
  return initPromise;
}

/**
 * Return the top-k most relevant guideline chunks for a query, or [] if RAG is
 * disabled or the embedding model is unavailable.
 */
export async function retrieveGuidelines(query: string, k = 3): Promise<GuidelineChunk[]> {
  if (disabled || !query.trim()) return [];
  try {
    const index = await ensureIndex();
    const qVec = await embed(query);
    return index
      .map(c => ({ c, score: cosine(qVec, c.vec) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map(({ c }) => ({ id: c.id, title: c.title, text: c.text }));
  } catch (err) {
    // Embedding model probably not pulled — disable for this process so we
    // don't retry on every request, and continue ungrounded.
    disabled = true;
    initPromise = null;
    console.warn(`[rag] guideline retrieval disabled (${(err as Error).message}). Pull "${env.OLLAMA_MODEL_EMBED}" to enable.`);
    return [];
  }
}

/** Format retrieved chunks as a prompt block, or '' if none. */
export function formatGuidelines(chunks: GuidelineChunk[]): string {
  if (chunks.length === 0) return '';
  return (
    'Relevant nutrition guidelines (WHO / ICMR-NIN) to ground your answer:\n' +
    chunks.map(c => `- ${c.title}: ${c.text}`).join('\n')
  );
}
