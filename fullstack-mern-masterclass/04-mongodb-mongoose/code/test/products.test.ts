import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test, type TestContext } from 'node:test';
import type { Express } from 'express';
import request from 'supertest';
import { MAX_IMAGE_BYTES } from '../src/products/product.routes.ts';
import { MongoProductRepository } from '../src/products/mongo-product.repository.ts';
import { KEY, keyboard, testApp as baseApp } from './helpers.ts';
import { startMongo, type TestMongo } from './mongo.ts';

// The same tests as Module 3. Only the storage behind the API has changed.
let mongo: TestMongo;
before(async () => { mongo = await startMongo(); });
after(() => mongo.stop());
const testApp = async (t: TestContext) => {
  const { products } = await mongo.fresh();
  return baseApp(t, {}, { products: new MongoProductRepository(products) });
};

const create = (app: Express, body: object = keyboard) => request(app).post('/v1/products').set('x-api-key', KEY).send(body);

test('create, read, update, delete', async (t) => {
  const app = await testApp(t);
  const created = await create(app).expect(201);
  const { id } = created.body.data;
  assert.equal(created.body.data.sku, 'KB-100');
  assert.equal(created.headers['location'], `/v1/products/${id}`);
  assert.deepEqual((await request(app).get(`/v1/products/${id}`).expect(200)).body.data, created.body.data);

  const updated = await request(app).patch(`/v1/products/${id}`).set('x-api-key', KEY).send({ name: 'New name' }).expect(200);
  assert.equal(updated.body.data.name, 'New name');
  assert.equal(updated.body.data.stock, 5, 'PATCH must not reset fields it was not given');

  await request(app).delete(`/v1/products/${id}`).set('x-api-key', KEY).expect(204);
  await request(app).get(`/v1/products/${id}`).expect(404);
});
test('writes need the key, and duplicates conflict', async (t) => {
  const app = await testApp(t);
  await request(app).post('/v1/products').send(keyboard).expect(401);
  await request(app).post('/v1/products').set('x-api-key', 'wrong').send(keyboard).expect(401);
  await create(app).expect(201);
  assert.equal((await create(app).expect(409)).body.error.code, 'CONFLICT');
});
test('validation lists every problem and rejects unknown fields', async (t) => {
  const app = await testApp(t);
  const res = await create(app, { sku: '!', name: '', pricePaise: 1.5, category: 'cars', isFeatured: true }).expect(400);
  assert.ok(res.body.error.details.length >= 5);
  await request(app).get('/v1/products/not-a-uuid').expect(400);
  await request(app).get('/v1/products?limit=1000').expect(400);
  await request(app).get('/v1/products?sort=passwordHash').expect(400);
  await request(app).patch(`/v1/products/${randomUUID()}`).set('x-api-key', KEY).send({}).expect(400);
});
test('v1 filters, sorts and pages', async (t) => {
  const app = await testApp(t);
  for (let i = 1; i <= 5; i++) await create(app, { ...keyboard, sku: `KB-${i}00`, pricePaise: i * 100 }).expect(201);
  await create(app, { ...keyboard, sku: 'MS-100', name: 'Mouse', category: 'mice', pricePaise: 50 }).expect(201);
  const res = await request(app).get('/v1/products?category=keyboards&minPrice=200&sort=-pricePaise&limit=3&page=2').expect(200);
  assert.deepEqual(res.body.data.map((p: { pricePaise: number }) => p.pricePaise), [200]);
  assert.deepEqual(res.body.meta, { page: 2, limit: 3, total: 4, totalPages: 2 });
  assert.equal((await request(app).get('/v1/products?search=mou')).body.data.length, 1);
});
test('v2 cursor visits each product once, even when new ones arrive', async (t) => {
  const app = await testApp(t);
  for (let i = 0; i < 5; i++) await create(app, { ...keyboard, sku: `KB-${i}00` }).expect(201);
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const res: request.Response = await request(app).get('/v2/products').query({ limit: 2, ...(cursor ? { cursor } : {}) }).expect(200);
    seen.push(...res.body.data.map((p: { sku: string }) => p.sku));
    cursor = res.body.meta.nextCursor;
    if (seen.length === 2) {
      await new Promise((r) => setTimeout(r, 5));
      await create(app, { ...keyboard, sku: 'KB-NEW' }).expect(201);
    }
  } while (cursor);
  assert.deepEqual([...seen].sort(), ['KB-000', 'KB-100', 'KB-200', 'KB-300', 'KB-400']);
  await request(app).get('/v2/products?cursor=garbage').expect(400);
});
test('v2 changes the price shape and v1 does not', async (t) => {
  const app = await testApp(t);
  const { id } = (await create(app)).body.data;
  const v2 = (await request(app).get(`/v2/products/${id}`)).body.data;
  assert.deepEqual(v2.price, { amount: 499_900, currency: 'INR' });
  assert.equal(v2.pricePaise, undefined);
});
test('image upload checks bytes, size and permission', async (t) => {
  const app = await testApp(t);
  const { id } = (await create(app)).body.data;
  const send = (data: Buffer, name = 'a.png', field = 'image') =>
    request(app).post(`/v1/products/${id}/image`).set('x-api-key', KEY).attach(field, data, name);
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(20)]);

  const saved = await send(png, '../../evil.png').expect(200);
  assert.match(saved.body.data.imageUrl, /^\/images\/[\w-]{36}\.png$/);
  const image = await request(app).get(saved.body.data.imageUrl).expect(200).expect('content-type', 'image/png');
  assert.equal(image.headers['x-content-type-options'], 'nosniff');
  await send(Buffer.from('<script>alert(1)</script>')).expect(415);
  await send(Buffer.alloc(MAX_IMAGE_BYTES + 1)).expect(413);
  await send(png, 'a.png', 'wrong').expect(400);
  await request(app).post(`/v1/products/${id}/image`).set('x-api-key', KEY).expect(400);
  await request(app).post(`/v1/products/${id}/image`).expect(401);
});
