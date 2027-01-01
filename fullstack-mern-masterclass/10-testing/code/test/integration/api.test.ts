import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { MongoCatalog, MongoOrderRepository } from '../../src/orders/mongo-orders.ts';
import { OrderService } from '../../src/orders/order.service.ts';
import { aCoupon, NOON } from '../support/builders.ts';
import { useMongo } from '../support/mongo.ts';
import { JWT_SECRET, tokenFor } from '../support/tokens.ts';

/** Everything is real (HTTP, validation, login, MongoDB) except the payment provider. */
describe('orders API', () => {
  const mongo = useMongo();
  let app: Express, asha: string, ravi: string, paymentResult: 'paid' | 'declined' | Error, errors: unknown[];

  beforeEach(async () => {
    const db = mongo.newDb();
    const { code, ...coupon } = aCoupon();
    await db.collection<{ _id: string; pricePaise: number }>('products').insertOne({ _id: 'kb', pricePaise: 60_000 });
    await db.collection<{ _id: string }>('coupons').insertOne({ _id: code, ...coupon });
    const repository = new MongoOrderRepository(db);
    await repository.createIndexes();
    paymentResult = 'paid';
    errors = [];
    let id = 0;
    const orders = new OrderService({
      orders: repository, catalog: new MongoCatalog(db), newId: () => `o${++id}`, now: () => NOON,
      payments: { async charge() { if (paymentResult instanceof Error) throw paymentResult; return paymentResult; } },
    });
    app = createApp({ orders, jwtSecret: JWT_SECRET, onError: (e) => errors.push(e) });
    [asha, ravi] = await Promise.all([tokenFor('asha'), tokenFor('ravi')]);
  });
  const place = (token: string, body: object) => request(app).post('/orders').auth(token, { type: 'bearer' }).send(body);
  const keyboard = { lines: [{ productId: 'kb', quantity: 1 }] };

  it('places an order, shows it to its owner only, and cancels it once', async () => {
    const created = await place(asha, { ...keyboard, couponCode: 'NEW10' });
    expect(created.status).toBe(201);
    expect(created.headers['location']).toBe('/orders/o1');
    expect(created.body).toMatchObject({ data: { status: 'paid', price: { totalPaise: 54_000 } } });

    await request(app).get('/orders/o1').auth(asha, { type: 'bearer' }).expect(200);
    await request(app).get('/orders/o1').auth(ravi, { type: 'bearer' }).expect(404);
    await request(app).post('/orders/o1/cancel').auth(asha, { type: 'bearer' }).expect(204);
    await request(app).post('/orders/o1/cancel').auth(asha, { type: 'bearer' }).expect(409);
  });
  it('does not let the client choose the price or the user', async () => {
    await place(asha, { ...keyboard, totalPaise: 1 }).expect(400);
    await place(asha, { ...keyboard, userId: 'ravi' }).expect(400);
  });
  it.each([
    ['an empty cart', { lines: [] }],
    ['a negative quantity', { lines: [{ productId: 'kb', quantity: -1 }] }],
    ['an operator instead of a text', { lines: [{ productId: { $ne: null }, quantity: 1 }] }],
  ])('refuses %s', async (_name, body) => {
    await place(asha, body).expect(400);
  });
  it('refuses missing, expired and foreign tokens', async () => {
    await request(app).post('/orders').send(keyboard).expect(401);
    await place(await tokenFor('asha', { expires: '-1m' }), keyboard).expect(401);
    await place(await tokenFor('asha', { secret: 'another-secret-another-secret-another' }), keyboard).expect(401);
  });
  it('translates failures, and never shows internal details', async () => {
    paymentResult = 'declined';
    expect((await place(asha, keyboard)).status).toBe(402);
    paymentResult = new Error('password of the payment service is hunter2');
    const broken = await place(asha, keyboard);
    expect(broken.status).toBe(500);
    expect(broken.text).not.toContain('hunter2');
    expect(errors).toHaveLength(1);
    await request(app).post('/orders').auth(asha, { type: 'bearer' }).type('json').send('{broken').expect(400);
  });
});
