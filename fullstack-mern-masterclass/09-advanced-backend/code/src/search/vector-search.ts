import { best, type Hit } from './keyword-search.ts';

/** 1 = same direction (same meaning), 0 = nothing in common. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) throw new Error('Vectors from different models cannot be compared');
  let dot = 0, lengthA = 0, lengthB = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i]! * b[i]!; lengthA += a[i]! ** 2; lengthB += b[i]! ** 2; }
  return lengthA === 0 || lengthB === 0 ? 0 : dot / Math.sqrt(lengthA * lengthB);
}

/** Compares with every document. Exact, and fine up to some ten thousand. Databases use an approximate index (HNSW). */
export class VectorIndex {
  readonly #vectors = new Map<string, readonly number[]>();
  add(id: string, vector: readonly number[]): void { this.#vectors.set(id, vector); }
  search(query: readonly number[], { limit = 10, minScore = 0 } = {}): Hit[] {
    return best(new Map([...this.#vectors].map(([id, v]) => [id, cosineSimilarity(query, v)] as const).filter(([, s]) => s > minScore)), limit);
  }
}

/** Joins result lists by POSITION, because their scores have different units (reciprocal rank fusion). */
export function combine(lists: readonly (readonly Hit[])[], limit = 10, k = 60): Hit[] {
  const scores = new Map<string, number>();
  for (const list of lists) list.forEach(({ id }, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)));
  return best(scores, limit);
}
