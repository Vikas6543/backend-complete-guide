// The real start file. Only the end-to-end test runs it, as its own process.
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { z } from 'zod';
import { createApp } from './app.ts';
import { MongoCatalog, MongoOrderRepository } from './orders/mongo-orders.ts';
import { OrderService } from './orders/order.service.ts';

const env = z
  .object({ PORT: z.coerce.number().default(3000), MONGODB_URL: z.string(), JWT_SECRET: z.string().min(32), PAYMENT_URL: z.url() })
  .parse(process.env);

const client = await new MongoClient(env.MONGODB_URL).connect();
const db = client.db('shop');
const repository = new MongoOrderRepository(db);
await repository.createIndexes();

const orders = new OrderService({
  orders: repository,
  catalog: new MongoCatalog(db),
  payments: {
    // Shortened. Module 9 shows what a real payment needs.
    async charge(input) {
      const res = await fetch(env.PAYMENT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(5_000) });
      if (res.status === 402) return 'declined';
      if (!res.ok) throw new Error(`Payment service answered ${res.status}`);
      return 'paid';
    },
  },
  newId: randomUUID,
  now: () => new Date(),
});
const server = createApp({ orders, jwtSecret: env.JWT_SECRET, onError: (error) => console.error(error) }).listen(env.PORT, '127.0.0.1', () => {
  const address = server.address();
  console.log(`listening on ${typeof address === 'object' ? address?.port : address}`);
});
process.once('SIGTERM', () => {
  server.close(() => void client.close());
});
