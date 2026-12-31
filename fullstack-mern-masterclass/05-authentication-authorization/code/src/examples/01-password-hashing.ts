// npm run ex src/examples/01-password-hashing.ts
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { hashPassword, verifyPassword } from '../auth/passwords.ts';

const started = performance.now();
let n = 0;
while (performance.now() - started < 300) { createHash('sha256').update(`guess${n}`).digest(); n++; }
const sha = Math.round(n / 0.3);
const begun = performance.now();
for (let i = 0; i < 10; i++) await hashPassword(`guess${i}`);
const argon = Math.round(10_000 / (performance.now() - begun));
console.log(`guesses per second on one core: SHA-256 ~${sha.toLocaleString('en')}, Argon2id ~${argon}`);

const hash = await hashPassword('correct horse battery');
console.log(hash.slice(0, 40) + '...  (algorithm, version, cost, salt, hash)');
console.log('same password, different hash:', hash !== await hashPassword('correct horse battery'));
console.log('verify:', await verifyPassword(hash, 'correct horse battery'), await verifyPassword(hash, 'wrong'));
