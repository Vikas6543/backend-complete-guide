// node examples/04-field-encryption.ts
import { randomBytes } from 'node:crypto';
import { FieldEncryption } from '../src/crypto/field-encryption.ts';

const attempt = (work: () => string) => { try { return work(); } catch { return 'refused'; } };
const old = { k1: randomBytes(32) };
const indexKey = randomBytes(32);
const before = new FieldEncryption({ current: 'k1', keys: old, indexKey });

const stored = before.encrypt('ABCDE1234F', 'user:asha:pan');
console.log('stored:                  ', stored);
console.log('read again:              ', before.decrypt(stored, 'user:asha:pan'));
console.log("copied to Ravi's record: ", attempt(() => before.decrypt(stored, 'user:ravi:pan')));
console.log('one character changed:   ', attempt(() => before.decrypt(stored.slice(0, -1) + (stored.endsWith('A') ? 'Q' : 'A'), 'user:asha:pan')));
console.log('same text, encrypted twice, is equal:', stored === before.encrypt('ABCDE1234F', 'user:asha:pan'));
console.log('search index is equal:   ', before.searchIndex('ABCDE1234F') === before.searchIndex(' abcde1234f'));

const after = new FieldEncryption({ current: 'k2', keys: { ...old, k2: randomBytes(32) }, indexKey });
console.log('after changing the key:  ', after.decrypt(stored, 'user:asha:pan'), '| encrypt again:', after.isOutdated(stored));
