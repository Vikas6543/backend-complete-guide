// Plain JavaScript, so a worker can load it without a TypeScript loader.
import { parentPort } from 'node:worker_threads';

function countPrimes(limit) {
  let count = 0;
  for (let n = 2; n <= limit; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) count++;
  }
  return count;
}

parentPort.on('message', (limit) => {
  if (typeof limit !== 'number') throw new TypeError('limit must be a number');
  parentPort.postMessage(countPrimes(limit));
});
