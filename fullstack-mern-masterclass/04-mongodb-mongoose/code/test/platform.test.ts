import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import request from 'supertest';
import { openApiDocument } from '../src/docs/openapi.ts';
import { InMemoryProductRepository } from '../src/products/product.repository.ts';
import { KEY, keyboard, testApp } from './helpers.ts';

test('errors share one shape and carry the request id', async (t) => {
  const app = await testApp(t);
  const missing = await request(app).get('/nope').set('x-request-id', 'abc-1').expect(404);
  assert.deepEqual(missing.body, { error: { code: 'ROUTE_NOT_FOUND', message: 'No route for GET /nope', requestId: 'abc-1' } });
  const post = (type: string, body: string) => request(app).post('/v1/products').set('x-api-key', KEY).set('content-type', type).send(body);
  assert.equal((await post('application/json', '{"a":').expect(400)).body.error.code, 'BAD_REQUEST');
  assert.equal((await post('application/json', `{"a":"${'x'.repeat(200_000)}"}`).expect(413)).body.error.code, 'PAYLOAD_TOO_LARGE');
  await post('text/plain', 'hello').expect(400);
  await request(app).get('/v1/products/%E0%A4%A').expect(400);
});
test('unexpected errors are hidden', async (t) => {
  class Broken extends InMemoryProductRepository {
    override async findById(): Promise<never> { throw new Error('mongodb://user:pw@host refused'); }
  }
  const app = await testApp(t, {}, { products: new Broken() });
  const res = await request(app).get(`/v1/products/${randomUUID()}`).expect(500);
  assert.ok(!res.text.includes('mongodb'));
});
test('CORS allows only listed origins', async (t) => {
  const app = await testApp(t);
  const from = (origin: string) => request(app).options('/v1/products').set('origin', origin).set('access-control-request-method', 'POST');
  assert.equal((await from('https://shop.example')).headers['access-control-allow-origin'], 'https://shop.example');
  assert.equal((await from('https://evil.example')).headers['access-control-allow-origin'], undefined);
});
test('rate limit answers 429 with Retry-After and spares health checks', async (t) => {
  const app = await testApp(t, { RATE_LIMIT_PER_MINUTE: '2' });
  await request(app).get('/v1/products').expect(200);
  await request(app).get('/v2/products').expect(200);
  const limited = await request(app).get('/v1/products').expect(429);
  assert.equal(limited.body.error.code, 'RATE_LIMITED');
  assert.ok(Number(limited.headers['retry-after']) > 0);
  await request(app).get('/livez').expect(200);
});
test('large responses are compressed and ETags give 304', async (t) => {
  const app = await testApp(t);
  for (let i = 0; i < 10; i++) await request(app).post('/v1/products').set('x-api-key', KEY).send({ ...keyboard, sku: `KB-${i}00` });
  const res = await request(app).get('/v1/products').set('accept-encoding', 'gzip').expect('content-encoding', 'gzip');
  await request(app).get('/v1/products').set('if-none-match', res.headers['etag'] as string).expect(304);
});
test('readiness fails while stopping, liveness does not', async (t) => {
  const app = await testApp(t, {}, { isStopping: () => true });
  await request(app).get('/readyz').expect(503).expect('connection', 'close');
  await request(app).get('/livez').expect(200);
  const noDatabase = await testApp(t, {}, { isDatabaseUp: () => false });
  await request(noDatabase).get('/readyz').expect(503);
  await request(noDatabase).get('/livez').expect(200);
});
test('every documented route exists, and docs are off in production', async (t) => {
  const app = await testApp(t);
  for (const [path, methods] of Object.entries(openApiDocument.paths)) {
    for (const method of Object.keys(methods) as Array<'get' | 'post' | 'patch' | 'delete'>) {
      const res = await request(app)[method](path.replace('{id}', randomUUID()));
      assert.notEqual(res.body.error?.code, 'ROUTE_NOT_FOUND', `${method} ${path}`);
    }
  }
  await request(app).get('/docs/').expect(200);
  const production = await testApp(t, { NODE_ENV: 'production' });
  await request(production).get('/openapi.json').expect(404);
});
