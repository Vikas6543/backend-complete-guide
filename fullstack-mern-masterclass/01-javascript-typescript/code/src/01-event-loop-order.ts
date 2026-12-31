// Predict the output before you run: npm run ex src/01-event-loop-order.ts
import { readFile } from 'node:fs/promises';
import { readFile as readFileCb } from 'node:fs';

const log = (msg: string) => console.log(msg);

function partOne(): Promise<void> {
  return new Promise((done) => {
    log('1. sync start');
    setTimeout(() => {
      log('6. timer (macrotask)');
      Promise.resolve().then(() => log('7. microtask queued by the timer'));
      setTimeout(() => {
        log('8. second timer');
        done();
      }, 0);
    }, 0);
    // Scheduling from inside a promise callback keeps the order below the same
    // in ES modules and CommonJS. See the theory notes for why that matters.
    Promise.resolve().then(() => {
      log('3. promise microtask');
      process.nextTick(() => log('5. nextTick (after the promise queue drains)'));
      queueMicrotask(() => log('4. nested microtask, still same drain'));
    });
    log('2. sync end');
  });
}

// Inside an I/O callback, setImmediate always beats setTimeout(0):
// the check phase comes straight after the poll phase.
function partTwo(): Promise<void> {
  return new Promise((done) => {
    readFileCb(import.meta.filename, () => {
      setTimeout(() => {
        log('B. timeout');
        done();
      }, 0);
      setImmediate(() => log('A. immediate'));
    });
  });
}

// await splits a function: everything after it is a microtask continuation.
async function partThree(): Promise<void> {
  const worker = async (name: string) => {
    log(`${name}: runs synchronously until the first await`);
    await null;
    log(`${name}: resumed`);
  };
  const a = worker('w1');
  const b = worker('w2');
  log('caller continues before either worker resumes');
  await Promise.all([a, b]);
}

await partOne();
log('--- I/O callback ---');
await partTwo();
log('--- await ---');
await partThree();
await readFile(import.meta.filename);
