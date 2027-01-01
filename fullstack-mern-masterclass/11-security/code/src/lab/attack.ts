// npm run lab
// Attacks two shops that run only on this computer. Never try this on systems
// that do not belong to you: without written permission it is a crime.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { rm } from 'node:fs/promises';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { AuditLog } from '../audit/audit-log.ts';
import { prepare } from './data.ts';
import { createSecureApp } from './secure-app.ts';
import { createVulnerableApp } from './vulnerable-app.ts';

const servers: Server[] = [];
async function start(listener: RequestListener): Promise<string> {
  const server = createServer(listener).listen(0, '127.0.0.1'); // not reachable from outside
  servers.push(server);
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

interface Answer { status: number; text: string; headers: Headers }
type Send = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Answer>;

/** Every attack returns true if it was successful. */
const attacks: [string, (send: Send, internal: string) => Promise<boolean>][] = [
  ['NoSQL injection: log in as administrator without a password', async (send) =>
    (await send('POST', '/login', { email: 'admin@example.com', password: { $ne: null } })).status === 200],
  ["Broken access control: read Asha's order as Eve", async (send) => (await send('GET', '/orders/1001')).text.includes('Lake Road')],
  ['Mass assignment: make myself an administrator', async (send) => (await send('PATCH', '/me', { name: 'Eve', role: 'admin' })).text.includes('"role":"admin"')],
  ['Stored XSS: script in a review', async (send) => {
    await send('POST', '/reviews', { productId: 'kb', author: 'Eve', text: '<script>steal()</script>', link: 'https://example.com' });
    await send('POST', '/reviews', { productId: 'kb', text: '<script>steal()</script>', link: 'https://example.com' });
    return (await send('GET', '/products/kb')).text.includes('<script>');
  }],
  ['XSS through a link: javascript:', async (send) => {
    await send('POST', '/reviews', { productId: 'kb2', text: 'nice', link: 'javascript:steal()' });
    return (await send('GET', '/products/kb2')).text.includes('href="javascript:');
  }],
  ["CSRF: another website changes Eve's email", async (send) =>
    (await send('POST', '/me/email', 'email=attacker@evil.example', { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' })).status < 300],
  ['SSRF: read an internal service through the shop', async (send, internal) => (await send('POST', '/import-image', { url: internal })).text.includes('cloud-credentials')],
  ['Path traversal: read a file outside the folder', async (send) => (await send('GET', '/invoices/..%2Fdatabase.env')).text.includes('DB_PASSWORD')],
  ['Open redirect: a link that leads to the attacker', async (send) => (await send('GET', '/continue?to=//evil.example/login')).headers.get('location')!.includes('evil')],
  ['Information leak: error with internal details', async (send) => /node_modules|\.ts:\d+/.test((await send('POST', '/login', '{broken', { 'content-type': 'application/json' })).text)],
  ['Missing headers: page can be framed, no CSP', async (send) => !(await send('GET', '/products/kb')).headers.has('content-security-policy')],
];

const mongo = await MongoMemoryServer.create();
const client = await new MongoClient(mongo.getUri()).connect();
// Stands for the address 169.254.169.254, where a cloud server gets its credentials.
const internal = await start((_req, res) => res.end('cloud-credentials: AKIA...'));

async function attackShop(secure: boolean) {
  const db = client.db(secure ? 'secure' : 'vulnerable');
  const folder = await prepare(db, secure);
  const audit = new AuditLog(randomBytes(32));
  let base = '';
  base = await start(secure ? createSecureApp({ db, folder, audit, ownOrigin: () => base, log: console.error }) : createVulnerableApp(db, folder));
  let cookie = '';
  const send: Send = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method, redirect: 'manual',
      headers: { origin: base, cookie, ...(typeof body === 'object' && { 'content-type': 'application/json' }), ...headers },
      ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    return { status: res.status, text: await res.text(), headers: res.headers };
  };
  const login = await send('POST', '/login', { email: 'eve@example.com', password: 'eve-password-1' });
  if (login.status !== 200) throw new Error('The normal login does not work');
  cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const results: boolean[] = [];
  for (const [, attack] of attacks) results.push(await attack(send, internal));
  await rm(folder, { recursive: true, force: true });
  return { results, audit };
}
const [weak, strong] = [await attackShop(false), await attackShop(true)];
console.log(`${'Attack'.padEnd(64)}vulnerable  secure`);
attacks.forEach(([name], i) => console.log(`${name.padEnd(64)}${(weak.results[i] ? 'SUCCESS' : 'failed').padEnd(12)}${strong.results[i] ? 'SUCCESS' : 'failed'}`));
console.log('\nNoticed by the secure shop:');
for (const { event } of strong.audit.entries.filter((e) => e.event.result === 'denied')) console.log(`  ${event.who} ${event.action} ${event.target}: ${event.result}`);

for (const server of servers) { server.closeAllConnections(); server.close(); }
await client.close();
await mongo.stop();
process.exitCode = strong.results.some(Boolean) ? 1 : 0;
