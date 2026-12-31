// npm run ex src/02-loop-phases.ts
import { readFile } from 'node:fs';
import { createServer } from 'node:net';

const server = createServer().listen(0, '127.0.0.1', () => {
  readFile(import.meta.filename, () => {
    console.log('poll:   file read callback');
    setTimeout(() => console.log('timers: setTimeout 0'), 0);
    setImmediate(() => {
      console.log('check:  setImmediate');
      process.nextTick(() => console.log('  between callbacks: nextTick'));
      Promise.resolve().then(() => console.log('  between callbacks: promise'));
    });
    setImmediate(() => console.log('check:  second setImmediate'));
    server.close(() => console.log('close:  server closed'));
  });
});
