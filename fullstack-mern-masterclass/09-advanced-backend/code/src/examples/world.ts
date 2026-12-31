import { MongoClient, type Db } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';

/** A temporary MongoDB that counts the commands it receives. */
export async function withMongo(work: (db: Db, commands: { count: number }) => Promise<void>): Promise<void> {
  const server = await MongoMemoryServer.create();
  const client = await new MongoClient(server.getUri(), { monitorCommands: true }).connect();
  const commands = { count: 0 };
  client.on('commandStarted', (e) => { if (['find', 'aggregate', 'getMore'].includes(e.commandName)) commands.count++; });
  try { await work(client.db('examples'), commands); } finally { await client.close(); await server.stop(); }
}
export async function median(work: () => Promise<unknown>, times = 7): Promise<string> {
  const all: number[] = [];
  for (let i = 0; i < times; i++) { const start = performance.now(); await work(); all.push(performance.now() - start); }
  return `${all.sort((a, b) => a - b)[Math.floor(times / 2)]!.toFixed(1)} ms`;
}
