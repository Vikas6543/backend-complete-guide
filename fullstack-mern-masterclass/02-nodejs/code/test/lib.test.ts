import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/lib/config.ts';
import { atomicWriteFile, resolveInside } from '../src/lib/files.ts';
import { createLogger, requestContext } from '../src/lib/logger.ts';
import { WorkerPool } from '../src/lib/worker-pool.ts';

const primes = new URL('../src/workers/primes.mjs', import.meta.url);

test('atomicWriteFile replaces the file and cleans up after failure', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mern-02-'));
  try {
    const file = path.join(dir, 'a.txt');
    await atomicWriteFile(file, 'one');
    await atomicWriteFile(file, 'two');
    assert.equal(await readFile(file, 'utf8'), 'two');
    await assert.rejects(atomicWriteFile(dir, 'a folder is in the way'));
    assert.deepEqual(await readdir(dir), ['a.txt']);
    assert.ok(!(await readdir(path.dirname(dir))).some((f) => f.startsWith(`${path.basename(dir)}.`)));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('resolveInside blocks traversal but allows odd names', () => {
  assert.throws(() => resolveInside('uploads', '../secret'));
  assert.throws(() => resolveInside('uploads', '../uploads-old/a'));
  assert.throws(() => resolveInside('uploads', path.resolve('/etc/passwd')));
  assert.throws(() => resolveInside('uploads', 'a\0.png'));
  assert.equal(resolveInside('uploads', '..a/b'), path.resolve('uploads', '..a/b'));
});
test('loadConfig reports names, never values', () => {
  assert.throws(() => loadConfig({ SESSION_SECRET: 'leaky' }), (e: Error) => /SESSION_SECRET/.test(e.message) && !/leaky/.test(e.message));
});
test('logger adds the request id and redacts passwords', () => {
  const lines: string[] = [];
  const logger = createLogger('info', { write: (line) => { lines.push(line); } });
  requestContext.run({ requestId: 'r1' }, () => logger.info({ user: { password: 'hunter2' } }, 'x'));
  assert.equal(JSON.parse(lines[0] as string).requestId, 'r1');
  assert.ok(!lines[0]?.includes('hunter2'));
});
test('WorkerPool queues, survives a crash, bounds its queue and closes', async () => {
  const pool = new WorkerPool<unknown, number>(primes, 1, 2);
  const results = await Promise.allSettled([pool.run(10), pool.run('bad'), pool.run(100), pool.run(5)]);
  assert.deepEqual(results.map((r) => (r.status === 'fulfilled' ? r.value : (r.reason as Error).message)),
    [4, 'limit must be a number', 25, 'Pool queue is full']);
  const pending = assert.rejects(pool.run(5_000_000), /closed/);
  await pool.close();
  await pending;
  await assert.rejects(pool.run(1), /closed/);
});
