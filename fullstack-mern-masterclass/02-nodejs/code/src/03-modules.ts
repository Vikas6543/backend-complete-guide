// npm run ex src/03-modules.ts
import { createRequire } from 'node:module';
import { count, increment } from './modules/counter.ts';
import legacy from './modules/legacy.cjs'; // ESM can import CommonJS
import { atomicWriteFile } from '#lib/files.ts'; // package.json "imports"

increment();
console.log('ESM import is a live binding:', count);

legacy.increment();
const require = createRequire(import.meta.url);
console.log('CommonJS cache is shared:', require('./modules/legacy.cjs').count);

const again = await import('./modules/counter.ts');
console.log('modules are evaluated once:', again.count);
console.log('import.meta.dirname ends with src:', import.meta.dirname.endsWith('src'));
console.log('subpath import resolved:', typeof atomicWriteFile);
