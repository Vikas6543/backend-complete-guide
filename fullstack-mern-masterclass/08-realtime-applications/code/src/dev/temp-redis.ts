import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Redis } from 'ioredis';

export interface TempRedis { url: string; stop(): Promise<void> }

const HELP = `No Redis program was found. Choose one:
  Windows:  install Memurai Developer (https://www.memurai.com)
  macOS:    brew install redis
  Linux:    sudo apt install redis-server
  Docker:   docker run --rm -p 6390:6379 redis:8   and set REDIS_URL=redis://127.0.0.1:6390`;

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

/**
 * Starts a private Redis on a free port that saves nothing, for tests and
 * examples. It never touches a Redis that is already running, unless you set
 * REDIS_URL. All keys in this module have a prefix, so even that is safe.
 */
export async function startTempRedis(extraArgs: readonly string[] = []): Promise<TempRedis> {
  const given = process.env['REDIS_URL'];
  if (given && extraArgs.length === 0) return { url: given, stop: async () => {} };

  const port = await freePort();
  const dir = await mkdtemp(path.join(tmpdir(), 'course-redis-'));
  const args = ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--dir', dir, '--logfile', '', ...extraArgs];
  for (const program of ['redis-server', 'memurai']) {
    const child = spawn(program, args, { stdio: 'ignore', windowsHide: true });
    const started = await Promise.race([once(child, 'spawn').then(() => true), once(child, 'error').then(() => false)]).catch(() => false);
    if (!started) continue;
    const exited = once(child, 'exit');
    const stop = async () => { child.kill(); await exited; await rm(dir, { recursive: true, force: true, maxRetries: 5 }); };
    const url = `redis://127.0.0.1:${port}`;
    if (await answers(url)) return { url, stop };
    await stop();
    throw new Error(`${program} started but does not answer on port ${port}`);
  }
  await rm(dir, { recursive: true, force: true });
  throw new Error(HELP);
}

async function answers(url: string): Promise<boolean> {
  const client = new Redis(url, { lazyConnect: true, retryStrategy: () => 50 });
  client.on('error', () => {}); // expected until the server is ready
  try {
    return await Promise.race([client.ping().then(() => true, () => false), sleep(10_000, false, { ref: false })]);
  } finally {
    client.disconnect();
  }
}
