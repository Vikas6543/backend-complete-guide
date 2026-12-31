// npm run ex src/04-closures.ts
import { setTimeout as sleep } from 'node:timers/promises';

// 1. Private state without a class.
export function createCounter() {
  let count = 0;
  return { increment: () => ++count, read: () => count };
}

// 2. Single flight: concurrent callers share one in-progress promise.
// This prevents a "cache stampede" when many requests miss at the same moment.
export function singleFlight<T>(load: (key: string) => Promise<T>) {
  const inFlight = new Map<string, Promise<T>>();
  return (key: string): Promise<T> => {
    const existing = inFlight.get(key);
    if (existing) return existing;
    const promise = load(key).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };
}

let queries = 0;
const loadProduct = singleFlight(async (id: string) => {
  queries++;
  await sleep(20);
  return { id, name: 'Keyboard' };
});
await Promise.all(Array.from({ length: 100 }, () => loadProduct('p1')));
console.log('100 concurrent callers, queries made:', queries);

// 3. The classic loop trap: var has one binding, let has one per iteration.
const withVar: Array<() => number> = [];
for (var i = 0; i < 3; i++) withVar.push(() => i);
const withLet: Array<() => number> = [];
for (let j = 0; j < 3; j++) withLet.push(() => j);
console.log('var:', withVar.map((f) => f()), 'let:', withLet.map((f) => f()));

// 4. The server version of a stale closure: module state shared by requests.
let currentUser = '';
const unsafeHandler = async (user: string) => {
  currentUser = user;
  await sleep(5); // another request runs here and overwrites currentUser
  return `${user} sees data for ${currentUser}`;
};
console.log(await Promise.all([unsafeHandler('asha'), unsafeHandler('ravi')]));

const counter = createCounter();
counter.increment();
console.log('counter:', counter.read());
