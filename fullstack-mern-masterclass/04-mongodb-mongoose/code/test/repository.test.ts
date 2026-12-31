import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { MongoProductRepository } from '../src/products/mongo-product.repository.ts';
import { InMemoryProductRepository, type ProductRepository } from '../src/products/product.repository.ts';
import type { Product, ProductSort } from '../src/products/product.schema.ts';
import { startMongo, type TestMongo } from './mongo.ts';

const make = (n: number, over: Partial<Product> = {}): Product => ({
  id: randomUUID(), sku: `SKU-${n}`, name: `Item ${n}`, pricePaise: 100, category: 'audio', stock: 1, imageUrl: null,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...over,
});
let mongo: TestMongo;
before(async () => { mongo = await startMongo(); });
after(() => mongo.stop());

// A contract test: both implementations must behave the same.
const implementations: Record<string, () => Promise<ProductRepository>> = {
  memory: async () => new InMemoryProductRepository(),
  mongodb: async () => new MongoProductRepository((await mongo.fresh()).products),
};
for (const [name, create] of Object.entries(implementations)) {
  describe(`product repository: ${name}`, () => {
    test('round trip, duplicate, update, delete', async () => {
      const repo = await create();
      const a = make(1);
      assert.equal(await repo.insert(a), true);
      assert.equal(await repo.insert(make(1)), false);
      assert.deepEqual(await repo.findById(a.id), a);
      assert.deepEqual(await repo.update(a.id, { stock: 0 }), { ...a, stock: 0 });
      assert.equal(await repo.update(randomUUID(), { stock: 0 }), null);
      assert.equal(await repo.delete(a.id), true);
      assert.equal(await repo.delete(a.id), false);
    });
    test('equal sort values never repeat or vanish between pages', async () => {
      const repo = await create();
      const all = Array.from({ length: 9 }, (_, i) => make(i));
      for (const p of all) await repo.insert(p);
      const ids = all.map((p) => p.id).sort();
      for (const sort of ['pricePaise', '-createdAt'] satisfies ProductSort[]) {
        const pages = await Promise.all([0, 4, 8].map((skip) => repo.findPage({}, sort, skip, 4)));
        assert.deepEqual(pages.flatMap((p) => p.items.map((i) => i.id)).sort(), ids);
      }
      const seen: Product[] = [];
      for (let batch = await repo.findAfter({}, null, 4); batch.length > 0; batch = await repo.findAfter({}, batch.at(-1)!, 4)) seen.push(...batch);
      assert.deepEqual(seen.map((p) => p.id), [...ids].reverse());
    });
    test('search text is matched literally', async () => {
      const repo = await create();
      await repo.insert(make(1, { name: 'USB (C) cable' }));
      await repo.insert(make(2, { name: 'Other' }));
      const count = async (search: string) => (await repo.findPage({ search }, 'name', 0, 10)).total;
      assert.equal(await count('(c)'), 1);
      assert.equal(await count('.*'), 0);
    });
  });
}
test('mongodb: list queries use an index and do not sort in memory', async () => {
  const { products } = await mongo.fresh();
  const plan = async (query: object, sort: Record<string, 1 | -1>) =>
    JSON.stringify(await products.find(query).sort(sort).limit(5).explain('queryPlanner'));
  for (const [query, sort] of [
    [{}, { createdAt: -1, _id: -1 }],
    [{ category: 'audio' }, { createdAt: -1, _id: -1 }],
    [{ category: 'audio', pricePaise: { $gte: 5 } }, { pricePaise: -1, _id: -1 }],
  ] as const) {
    const winning = (await plan(query, sort)).split('"rejectedPlans"')[0] as string;
    assert.match(winning, /IXSCAN/);
    assert.doesNotMatch(winning, /COLLSCAN|"stage":"SORT"/);
  }
});
