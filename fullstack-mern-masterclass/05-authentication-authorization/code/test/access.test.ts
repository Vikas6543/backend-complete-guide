import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import request from 'supertest';
import { ROLES } from '../src/auth/permissions.ts';
import { defineOrderModel } from '../src/orders/order.model.ts';
import { startServer, type TestServer } from './helpers.ts';

let server: TestServer;
before(async () => { server = await startServer(); });
after(() => server.stop());
const product = () => ({ sku: `P-${randomUUID().slice(0, 8)}`, name: 'Keyboard', pricePaise: 100, category: 'keyboards' });

test('each role can do exactly what the table says', async () => {
  const { app, signUp } = await server.context();
  const expected = { customer: [403, 403], support: [403, 403], manager: [201, 403], admin: [201, 204] } as const;
  const admin = await signUp(undefined, 'admin');
  for (const role of ROLES) {
    const user = await signUp(undefined, role);
    const created = await request(app).post('/v1/products').set(user.bearer).send(product());
    const { id } = (await request(app).post('/v1/products').set(admin.bearer).send(product()).expect(201)).body.data;
    const deleted = await request(app).delete(`/v1/products/${id}`).set(user.bearer);
    assert.deepEqual([created.status, deleted.status], expected[role], role);
  }
  await request(app).post('/v1/products').send(product()).expect(401);
  await request(app).get('/v1/products').expect(200);
});
test('orders: own yes, another person\'s looks missing, support may read', async () => {
  const { app, db, signUp } = await server.context();
  const [owner, stranger, support] = [await signUp(), await signUp(), await signUp(undefined, 'support')];
  const _id = randomUUID();
  await defineOrderModel(db).create({ _id, customerId: owner.id, status: 'pending', totalPaise: 100, items: [{ productId: 'p', sku: 's', name: 'n', pricePaise: 100, quantity: 1 }] });
  const read = (user: typeof owner) => request(app).get(`/v1/orders/${_id}`).set(user.bearer);
  await read(owner).expect(200);
  await read(support).expect(200);
  const hidden = await read(stranger).expect(404);
  const missing = await request(app).get(`/v1/orders/${randomUUID()}`).set(stranger.bearer).expect(404);
  assert.equal(hidden.body.error.message, missing.body.error.message);
});
test('role changes apply at once, and nobody promotes themselves', async () => {
  const { app, signUp } = await server.context();
  const admin = await signUp(undefined, 'admin');
  const user = await signUp();
  const setRole = (by: typeof admin, id: string, role: string) => request(app).patch(`/v1/users/${id}/role`).set(by.bearer).send({ role });
  await setRole(user, user.id, 'admin').expect(403);
  await setRole(admin, admin.id, 'customer').expect(403);
  await setRole(admin, user.id, 'manager').expect(204);
  await request(app).post('/v1/products').set(user.bearer).send(product()).expect(201);
  await setRole(admin, user.id, 'customer').expect(204);
  await request(app).post('/v1/products').set(user.bearer).send(product()).expect(403);
});
test('disabled users are locked out immediately', async () => {
  const { app, models, signUp } = await server.context();
  const user = await signUp();
  await models.users.updateOne({ _id: user.id }, { $set: { disabledAt: new Date() } });
  await request(app).get('/v1/users/me').set(user.bearer).expect(401);
});
test('registration cannot set a role', async () => {
  const { post } = await server.context();
  await post('/register', { email: 'a@example.com', name: 'A', password: 'correct horse battery', role: 'admin' }).expect(400);
});
