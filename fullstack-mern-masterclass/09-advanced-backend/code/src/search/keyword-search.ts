export interface Hit { id: string; score: number }

const STOP = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'the', 'to', 'with']);
/** Text to words. Real engines also know grammar, languages and synonyms. */
export const tokenize = (text: string): string[] =>
  (text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((w) => !STOP.has(w)).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));

/** An inverted index: for each word, the documents that contain it. This is the core of every search engine. */
export class KeywordIndex {
  readonly #postings = new Map<string, Map<string, number>>();
  readonly #lengths = new Map<string, number>();
  #totalLength = 0;

  add(id: string, text: string): void {
    if (this.#lengths.has(id)) throw new Error(`${id} is already in the index`);
    const words = tokenize(text);
    for (const word of words) {
      const documents = this.#postings.get(word) ?? new Map<string, number>();
      documents.set(id, (documents.get(id) ?? 0) + 1);
      this.#postings.set(word, documents);
    }
    this.#lengths.set(id, words.length);
    this.#totalLength += words.length;
  }
  /** BM25: rare words count more, repeating a word helps less and less, long texts get no advantage. */
  search(query: string, limit = 10): Hit[] {
    const [k1, b] = [1.2, 0.75];
    const n = this.#lengths.size;
    const average = this.#totalLength / n;
    const scores = new Map<string, number>();
    for (const word of new Set(tokenize(query))) {
      const documents = this.#postings.get(word);
      if (!documents) continue;
      const rarity = Math.log(1 + (n - documents.size + 0.5) / (documents.size + 0.5));
      for (const [id, count] of documents) {
        const length = this.#lengths.get(id)! / average;
        scores.set(id, (scores.get(id) ?? 0) + rarity * (count * (k1 + 1)) / (count + k1 * (1 - b + b * length)));
      }
    }
    return best(scores, limit);
  }
}
export const best = (scores: ReadonlyMap<string, number>, limit: number): Hit[] =>
  [...scores].map(([id, score]) => ({ id, score })).sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1)).slice(0, limit);
