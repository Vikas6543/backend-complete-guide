// npm run ex src/examples/01-middleware-order.ts
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express, { type ErrorRequestHandler } from 'express';

const app = express();
app.use((_req, res, next) => {
  console.log('1 outer: before');
  res.on('finish', () => console.log('5 response finished'));
  next();
  console.log('4 outer: after next() returned; the handler may still be waiting');
});
app.use('/admin', (_req, _res, next) => { console.log('2 only for /admin'); next(); });
app.get('/admin/report', async (_req, res) => {
  console.log('3 handler starts');
  await null;
  res.send('ok');
});
app.get('/boom', async () => { throw new Error('async failure'); }); // Express 5 forwards this
app.use(((error: Error, _req, res, _next) => {
  console.log('E error handler:', error.message);
  res.status(500).send('failed');
}) satisfies ErrorRequestHandler);

const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
await (await fetch(`${base}/admin/report`)).text();
console.log('---');
console.log('status:', (await fetch(`${base}/boom`)).status);
server.closeAllConnections();
server.close();
