import { MongoClient, type Db } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll } from 'vitest';

/** One real MongoDB per test file, and a new empty database for each test that asks for one. */
export function useMongo(): { newDb: () => Db; url: () => string } {
  let server: MongoMemoryServer, client: MongoClient;
  let count = 0;
  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = await new MongoClient(server.getUri()).connect();
  });
  afterAll(async () => {
    await client.close();
    await server.stop();
  });
  return { newDb: () => client.db(`test-${++count}`), url: () => server.getUri() };
}
