// npm run ex src/12-type-safe-api.ts
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { ApiClientError, createClient } from './api/client.ts';
import { contract, type Order } from './api/contract.ts';
import { createApiServer } from './api/server.ts';

const orders: Order[] = [];
const server = createApiServer(contract, {
  listOrders: async () => orders,
  createOrder: async ({ body }) => {
    const order = { id: randomUUID(), createdAt: new Date().toISOString(), ...body };
    orders.push(order);
    return order;
  },
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

const api = createClient(contract, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
const created = await api.createOrder({ sku: 'KEYBOARD-1', quantity: 2 });
console.log('created:', created.sku, created.quantity);
console.log('listed:', (await api.listOrders()).length);
try {
  await api.createOrder({ sku: 'KEYBOARD-1', quantity: 0 });
} catch (error) {
  if (error instanceof ApiClientError) console.log(error.status, JSON.stringify(error.body));
}
server.closeAllConnections();
server.close();
