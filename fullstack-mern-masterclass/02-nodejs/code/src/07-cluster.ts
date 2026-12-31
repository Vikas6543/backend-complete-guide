// npm run ex src/07-cluster.ts
import cluster from 'node:cluster';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

if (cluster.isPrimary) {
  // Round robin is the default except on Windows, where the OS decides.
  cluster.schedulingPolicy = cluster.SCHED_RR;
  const workers = [cluster.fork(), cluster.fork()];
  const [address] = (await Promise.all(workers.map((w) => once(w, 'listening')))).map(([a]) => a as AddressInfo);
  const url = `http://127.0.0.1:${address?.port}`;
  const hits = new Map<string, number>();
  for (let i = 0; i < 10; i++) {
    const res = await fetch(url, { headers: { connection: 'close' } });
    const { worker, visits } = await res.json() as { worker: string; visits: number };
    hits.set(worker, visits);
  }
  console.log('each worker counted only its own visits:', [...hits.values()]);
  console.log('total:', [...hits.values()].reduce((a, b) => a + b, 0));
  await Promise.all(workers.map((w) => { const gone = once(w, 'exit'); w.kill(); return gone; }));
} else {
  let visits = 0; // not shared: every worker is a separate process
  createServer((_req, res) => {
    res.end(JSON.stringify({ worker: String(cluster.worker?.id), visits: ++visits }));
  }).listen(0, '127.0.0.1');
}
