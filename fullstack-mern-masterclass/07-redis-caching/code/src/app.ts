import express, { type ErrorRequestHandler, type Express } from 'express';
import type { Redis } from 'ioredis';
import type { Collection } from 'mongodb';
import { z } from 'zod';
import type { Cache } from './cache/cache.ts';
import { rateLimit } from './limits/rate-limit.ts';

export interface Product { _id: string; name: string; pricePaise: number }
export interface AppDeps {
  redis: Redis; products: Collection<Product>; cache: Cache;
  orderConfirmed: (orderId: string) => Promise<void>;
  onError: (error: unknown) => void;
  requestsPerMinute?: number;
}
// A strict pattern: IDs become Redis keys, so strangers must not choose any text they like.
const Id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const Fields = z.strictObject({ name: z.string().min(1).max(200), pricePaise: z.int().min(0) });
const notFound = { error: { code: 'NOT_FOUND' } };

export function createApp({ redis, products, cache, orderConfirmed, onError, requestsPerMinute = 600 }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  // req.ip is only correct behind a proxy if "trust proxy" is set (Module 3).
  app.use(rateLimit(redis, { name: 'api', burst: 60, perMinute: requestsPerMinute, who: (req) => req.ip ?? 'unknown', whenRedisFails: 'allow', onError }));

  app.get('/products/:id', async (req, res) => {
    const id = Id.parse(req.params.id);
    const product = await cache.getOrLoad(id, () => products.findOne({ _id: id }));
    if (product) res.json({ data: product }); else res.status(404).json(notFound);
  });
  app.post('/products', async (req, res) => {
    const { _id, ...fields } = Fields.extend({ _id: Id }).parse(req.body);
    await products.insertOne({ _id, ...fields });
    await cache.invalidate(_id); // "does not exist" may be cached
    res.status(201).json({ data: { _id, ...fields } });
  });
  app.patch('/products/:id', async (req, res) => {
    const id = Id.parse(req.params.id);
    const { name, pricePaise } = Fields.partial().refine((b) => Object.keys(b).length > 0).parse(req.body);
    const change = { ...(name !== undefined && { name }), ...(pricePaise !== undefined && { pricePaise }) };
    const product = await products.findOneAndUpdate({ _id: id }, { $set: change }, { returnDocument: 'after' });
    await cache.invalidate(id); // after the database, never before
    if (product) res.json({ data: product }); else res.status(404).json(notFound);
  });
  app.post('/orders/:id/confirmation-email', async (req, res) => {
    await orderConfirmed(Id.parse(req.params.id));
    res.status(202).json({ data: { status: 'queued' } });
  });

  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof z.ZodError) { res.status(400).json({ error: { code: 'INVALID' } }); return; }
    if ((error as { code?: unknown }).code === 11000) { res.status(409).json({ error: { code: 'CONFLICT' } }); return; }
    onError(error);
    res.status(500).json({ error: { code: 'INTERNAL' } });
  };
  app.use(errors);
  return app;
}
