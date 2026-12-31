// Standard (TC39) decorators: no experimentalDecorators flag needed.
// npm run ex src/11-decorators.ts
import { performance } from 'node:perf_hooks';

type AsyncMethod<This, Args extends unknown[], R> = (this: This, ...args: Args) => Promise<R>;

function timed<This, Args extends unknown[], R>(
  method: AsyncMethod<This, Args, R>,
  context: ClassMethodDecoratorContext<This, AsyncMethod<This, Args, R>>,
): AsyncMethod<This, Args, R> {
  const name = String(context.name);
  return async function (this: This, ...args: Args) {
    const start = performance.now();
    try {
      return await method.apply(this, args);
    } finally {
      console.log(`${name} finished in under ${Math.ceil((performance.now() - start) / 100) * 100}ms`);
    }
  };
}

// A decorator factory takes arguments and returns the decorator.
function requireRole(role: string) {
  return function <This extends { currentRole: string }, Args extends unknown[], R>(
    method: AsyncMethod<This, Args, R>,
    _context: ClassMethodDecoratorContext<This, AsyncMethod<This, Args, R>>,
  ): AsyncMethod<This, Args, R> {
    return async function (this: This, ...args: Args) {
      if (this.currentRole !== role) throw new Error(`Requires role: ${role}`);
      return method.apply(this, args);
    };
  };
}

class OrderService {
  currentRole: string;
  constructor(currentRole: string) { this.currentRole = currentRole; }

  @timed
  @requireRole('admin')
  async refund(orderId: string): Promise<string> {
    return `refunded ${orderId}`;
  }
}

console.log(await new OrderService('admin').refund('o1'));
await new OrderService('customer').refund('o1').catch((e: Error) => console.log('blocked:', e.message));
