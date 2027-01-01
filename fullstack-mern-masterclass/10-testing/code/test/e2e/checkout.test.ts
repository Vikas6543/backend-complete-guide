import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useMongo } from '../support/mongo.ts';
import { JWT_SECRET, tokenFor } from '../support/tokens.ts';

/**
 * The real program in its own process, with real settings and a real network.
 * Few of these: they are slow. They find what no other test can see, such as
 * a wrong variable name or a missing index at startup.
 */
describe('the running service', () => {
  const mongo = useMongo();
  const charged: unknown[] = [];
  let paymentProvider: Server, service: ChildProcess, url: string;

  beforeAll(async () => {
    paymentProvider = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += String(chunk); }).on('end', () => { charged.push(JSON.parse(body)); res.end('{}'); });
    }).listen(0, '127.0.0.1');
    await once(paymentProvider, 'listening');
    const client = await new MongoClient(mongo.url()).connect();
    await client.db('shop').collection<{ _id: string; pricePaise: number }>('products').insertOne({ _id: 'kb', pricePaise: 60_000 });
    await client.close();

    service = spawn(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, '../../src/server.ts')], {
      env: { ...process.env, PORT: '0', MONGODB_URL: mongo.url(), JWT_SECRET, PAYMENT_URL: `http://127.0.0.1:${(paymentProvider.address() as AddressInfo).port}` },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const port = await new Promise<string>((resolve, reject) => {
      let output = '';
      service.stdout!.on('data', (chunk) => { output += String(chunk); const match = /listening on (\d+)/.exec(output); if (match) resolve(match[1]!); });
      service.once('exit', (code) => reject(new Error(`The service ended with code ${code}`)));
    });
    url = `http://127.0.0.1:${port}`;
  });
  afterAll(async () => {
    if (service.exitCode === null) { service.kill(); await once(service, 'exit'); }
    paymentProvider.close();
  });

  it('a customer buys a keyboard and sees the order', async () => {
    const headers = { authorization: `Bearer ${await tokenFor('asha')}`, 'content-type': 'application/json' };
    const created = await fetch(`${url}/orders`, { method: 'POST', headers, body: JSON.stringify({ lines: [{ productId: 'kb', quantity: 1 }] }) });
    expect(created.status).toBe(201);
    const shown = await fetch(url + created.headers.get('location')!, { headers });
    expect(await shown.json()).toMatchObject({ data: { status: 'paid', price: { totalPaise: 60_000 } } });
    expect(charged).toEqual([{ orderId: expect.any(String) as string, amountPaise: 60_000 }]);
  });
});
