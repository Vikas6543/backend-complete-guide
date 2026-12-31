// npm run ex src/examples/04-search.ts
import { KeywordIndex } from '../search/keyword-search.ts';
import { combine, VectorIndex } from '../search/vector-search.ts';

const products = {
  p1: 'Wireless keyboard, quiet keys',
  p2: 'Mechanical keyboard with loud switches',
  p3: 'Laptop bag, waterproof',
  p4: 'Backpack for travel, rain cover included',
  p5: 'Noise cancelling headphones',
};
// Invented numbers for three meanings: [typing, carrying in bad weather, silence].
// A real model creates hundreds of numbers, whose single meaning nobody can name.
const vectors: Record<string, number[]> = { p1: [0.9, 0, 0.5], p2: [0.95, 0, 0.02], p3: [0.2, 0.9, 0], p4: [0, 0.95, 0], p5: [0.05, 0, 0.95] };
const queries: [string, number[]][] = [['mechanical keyboard', [1, 0, 0]], ['keep my notebook dry in the rain', [0.2, 1, 0]], ['silent keyboard', [0.8, 0, 0.7]]];

const words = new KeywordIndex();
const meanings = new VectorIndex();
for (const [id, text] of Object.entries(products)) { words.add(id, text); meanings.add(id, vectors[id]!); }
for (const [text, vector] of queries) {
  const byWord = words.search(text);
  const byMeaning = meanings.search(vector, { minScore: 0.6 });
  const show = (hits: { id: string; score: number }[]) => hits.map((h) => `${h.id} ${h.score.toFixed(2)}`).join(', ') || 'nothing';
  console.log(`"${text}"\n  by word:    ${show(byWord)}\n  by meaning: ${show(byMeaning)}\n  combined:   ${combine([byWord, byMeaning], 3).map((h) => h.id).join(', ')}`);
}
