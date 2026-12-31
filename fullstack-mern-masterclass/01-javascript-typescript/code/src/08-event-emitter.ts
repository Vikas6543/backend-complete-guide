// npm run ex src/08-event-emitter.ts
import { EventEmitter, once } from 'node:events';

interface OrderEvents {
  placed: [order: { id: string; total: number }];
  cancelled: [orderId: string, reason: string];
  error: [error: Error];
}

// The type argument makes event names and payloads type-checked.
const orders = new EventEmitter<OrderEvents>({ captureRejections: true });

orders.on('placed', (order) => console.log('1. email for', order.id));
orders.on('placed', (order) => console.log('2. analytics', order.total));
console.log('before emit');
orders.emit('placed', { id: 'o1', total: 500 });
console.log('after emit: listeners already ran, emit is synchronous');

// Without captureRejections, an async listener that throws becomes an
// unhandledRejection and ends the process.
orders.on('error', (error) => console.log('captured:', error.message));
orders.on('cancelled', async () => { throw new Error('refund service failed'); });
orders.emit('cancelled', 'o1', 'changed mind');
await new Promise((resolve) => setImmediate(resolve));

// An 'error' event with no listener throws.
try {
  new EventEmitter().emit('error', new Error('nobody is listening'));
} catch (error) {
  console.log('thrown from emit:', (error as Error).message);
}

// Await one event, with a deadline.
setTimeout(() => orders.emit('placed', { id: 'o2', total: 10 }), 10);
const [order] = await once(orders, 'placed', { signal: AbortSignal.timeout(1_000) });
console.log('awaited:', order.id);
