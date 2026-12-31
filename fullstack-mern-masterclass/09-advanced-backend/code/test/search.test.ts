import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BatchLoader } from '../src/performance/batch-loader.ts';
import { KeywordIndex, tokenize } from '../src/search/keyword-search.ts';
import { combine, cosineSimilarity, VectorIndex } from '../src/search/vector-search.ts';

test('words: accents, case, plural and small words do not matter', () => {
  assert.deepEqual(tokenize('The Cafés of Pune, with GLASS'), ['cafe', 'pune', 'glass']);
});
test('keyword search: rare words count more, and long texts get no advantage', () => {
  const index = new KeywordIndex();
  index.add('long', `keyboard ${'nice words about many things '.repeat(20)}`);
  index.add('short', 'keyboard');
  index.add('rare', 'keyboard ergonomic');
  assert.deepEqual(index.search('keyboards').map((h) => h.id), ['short', 'rare', 'long']);
  assert.equal(index.search('ergonomic keyboard')[0]!.id, 'rare');
  assert.deepEqual(index.search('banana'), []);
});
test('vector search and combining lists', () => {
  assert.equal(cosineSimilarity([1, 2], [2, 4]).toFixed(6), '1.000000');
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.throws(() => cosineSimilarity([1], [1, 2]));
  const index = new VectorIndex();
  index.add('a', [1, 0]); index.add('b', [0.7, 0.7]); index.add('c', [0, 1]);
  assert.deepEqual(index.search([1, 0.1], { limit: 2 }).map((h) => h.id), ['a', 'b']);
  const hits = (...ids: string[]) => ids.map((id) => ({ id, score: 1 }));
  assert.equal(combine([hits('x', 'both'), hits('y', 'both')])[0]!.id, 'both');
});
test('batch loader: one query, each key once, and errors are not remembered', async () => {
  const batches: number[][] = [];
  let broken = true;
  const loader = new BatchLoader<number, string>(async (keys) => { batches.push([...keys]); if (broken) throw new Error('db'); return new Map(keys.filter((k) => k < 10).map((k) => [k, `v${k}`])); });
  await assert.rejects(Promise.all([loader.get(1), loader.get(2)]));
  broken = false;
  assert.deepEqual(await Promise.all([loader.get(1), loader.get(2), loader.get(1), loader.get(99)]), ['v1', 'v2', 'v1', null]);
  assert.deepEqual(batches, [[1, 2], [1, 2, 99]]);
});
