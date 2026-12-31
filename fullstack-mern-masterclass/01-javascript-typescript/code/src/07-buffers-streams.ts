// npm run ex src/07-buffers-streams.ts
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

// --- Buffers: bytes, not characters ---
const text = 'naïve ₹500';
const bytes = Buffer.from(text, 'utf8');
console.log(`characters=${text.length} bytes=${bytes.length}`);
console.log('hex of rupee sign:', Buffer.from('₹').toString('hex'));
const view = bytes.subarray(0, 2); // shares memory, does not copy
view[0] = 0x4e;
console.log('subarray shares memory:', bytes.toString('utf8'));

// --- Streams: constant memory for any file size ---
const dir = await mkdtemp(path.join(tmpdir(), 'mern-'));
try {
  const source = path.join(dir, 'orders.csv');
  const ROWS = 200_000;

  // Writing by hand means respecting backpressure yourself.
  const out = createWriteStream(source);
  out.write('id,amount\n');
  let pauses = 0;
  for (let i = 1; i <= ROWS; i++) {
    if (!out.write(`order-${i},${i % 500}\n`)) {
      pauses++;
      await once(out, 'drain');
    }
  }
  out.end();
  await once(out, 'finish');
  console.log(`wrote ${ROWS} rows, paused for drain ${pauses > 0 ? 'many times' : 'never'}`);

  // pipeline() wires backpressure, error propagation and cleanup for you.
  const upper = new Transform({
    // Safe only because this file is ASCII. A chunk can end in the middle of a
    // multi-byte character, so decode other text with StringDecoder.
    transform(chunk: Buffer, _encoding, callback) {
      callback(null, chunk.toString('latin1').toUpperCase());
    },
  });
  const target = `${source}.gz`;
  await pipeline(createReadStream(source), upper, createGzip(), createWriteStream(target));
  console.log(`${(await stat(source)).size} bytes -> ${(await stat(target)).size} bytes gzipped`);

  // Line by line with async iteration.
  let total = 0;
  let isHeader = true;
  for await (const line of createInterface({ input: createReadStream(source), crlfDelay: Infinity })) {
    if (isHeader) { isHeader = false; continue; }
    total += Number(line.split(',')[1]);
  }
  console.log('sum of amounts:', total);
} finally {
  await rm(dir, { recursive: true, force: true });
}
