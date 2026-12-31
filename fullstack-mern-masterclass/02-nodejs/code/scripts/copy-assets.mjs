// tsc only emits TypeScript. Plain JavaScript files must be copied to dist.
import { cpSync } from 'node:fs';

for (const file of ['workers/primes.mjs', 'modules/legacy.cjs']) cpSync(`src/${file}`, `dist/${file}`);
