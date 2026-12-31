import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after } from 'node:test';
import { MongoClient, type Db } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

export async function setupMongo(): Promise<{ client: MongoClient; newDb: () => Db }> {
  const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const client = await new MongoClient(server.getUri()).connect();
  after(async () => { await client.close(); await server.stop(); });
  let n = 0;
  return { client, newDb: () => client.db(`test${++n}`) };
}
export async function serve(listener: RequestListener): Promise<string> {
  const server = createServer(listener).listen(0, '127.0.0.1');
  await once(server, 'listening');
  after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
